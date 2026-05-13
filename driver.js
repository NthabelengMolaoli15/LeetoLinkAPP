const user = session.getCurrentUser();
if(!user || user.role !== 'driver') window.location.href = 'index.html';

let map, driverMarker;
let driverLocation = { lat: -29.3251, lng: 27.4969 }; 
let isOnline = false;
let currentRideId = null;
let currentRequestData = null;
let driveInterval = null;
let activeChatRoom = null;
let currentClientId = null;

document.addEventListener('DOMContentLoaded', () => {
    map = L.map('map', { zoomControl: false }).setView([driverLocation.lat, driverLocation.lng], 14);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png').addTo(map);

    const carIcon = L.divIcon({
        className: 'custom-div-icon',
        html: "<div style='font-size:24px;'>🚕</div>",
        iconSize: [24, 24]
    });
    driverMarker = L.marker([driverLocation.lat, driverLocation.lng], { icon: carIcon }).addTo(map);

    // GPS tracking
    if (navigator.geolocation) {
        navigator.geolocation.watchPosition(pos => {
            driverLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            driverMarker.setLatLng([driverLocation.lat, driverLocation.lng]);
            if (isOnline && database) {
                database.ref('drivers/' + user.id).update({ location: driverLocation });
            }
        }, err => console.log('GPS error:', err), { enableHighAccuracy: true });
    }

    const dutyToggle = document.getElementById('dutyToggle');
    dutyToggle.addEventListener('click', () => {
        if (!database) return alert('Database not connected!');
        isOnline = !isOnline;
        
        database.ref('drivers/' + user.id).update({ online: isOnline, location: driverLocation });
        
        if(isOnline) {
            dutyToggle.innerText = 'Go Offline';
            dutyToggle.style.backgroundColor = 'var(--green)';
            listenForRides();
            listenForHelplineRides();
        } else {
            dutyToggle.innerText = 'Go Online';
            dutyToggle.style.backgroundColor = 'var(--black)';
            database.ref('rides').off('child_added');
            database.ref('helplineRides').off('child_added');
        }
    });

    // Notifications from Admin/Clients
    if (database) {
        database.ref('notifications/' + user.id).on('child_added', (snapshot) => {
            const notif = snapshot.val();
            showNotification(`💬 From ${notif.senderName || 'Unknown'}:\n${notif.text}`);
        });

        // Load my profile data
        database.ref('drivers/' + user.id).on('value', (snap) => {
            const data = snap.val();
            if (data) {
                // Update user object with latest data
                Object.assign(user, data);
                session.setCurrentUser(user);
                
                if (data.cars) updateCarList(data.cars);
            }
        });

        // Load ride history
        loadRideHistory();
    }
    
    // Pre-fill profile modal with registered data
    window.showProfileModal = () => {
        document.getElementById('profileModal').style.display = 'flex';
        document.getElementById('profileName').value = user.name || '';
        document.getElementById('profilePhone').value = user.phone || '';
    };
});

function listenForRides() {
    database.ref('rides').orderByChild('status').equalTo('requested').on('child_added', (snapshot) => {
        if (!isOnline || currentRideId) return;
        
        const rideData = snapshot.val();
        currentRideId = snapshot.key;
        currentRequestData = rideData;
        currentClientId = rideData.client?.id;
        
        document.getElementById('reqName').innerText = rideData.client?.name || 'Unknown';
        document.getElementById('reqPickup').innerText = rideData.pickupName || 'N/A';
        document.getElementById('reqDropoff').innerText = rideData.destinationName || rideData.destination?.name || 'N/A';
        document.getElementById('reqPayment').innerText = rideData.payment || 'Cash';
        
        document.getElementById('requestModal').style.display = 'block';
    });
}

function listenForHelplineRides() {
    database.ref('helplineRides').orderByChild('status').equalTo('pending_driver').on('child_added', (snapshot) => {
        if (!isOnline || currentRideId) return;
        
        const rideData = snapshot.val();
        if (rideData.driverId !== user.id) return;
        
        currentRideId = snapshot.key;
        currentRequestData = rideData;
        currentClientId = rideData.client?.id;
        
        document.getElementById('reqName').innerText = rideData.client?.name || 'Unknown';
        document.getElementById('reqPickup').innerText = rideData.pickupName || 'N/A';
        document.getElementById('reqDropoff').innerText = rideData.destinationName || 'N/A';
        document.getElementById('reqPayment').innerText = rideData.payment || 'Cash';
        
        document.getElementById('requestModal').style.display = 'block';
    });
}

function rejectRide() {
    if (currentRequestData) {
        const ridePath = currentRequestData.helpline ? 'helplineRides/' : 'rides/';
        database.ref(ridePath + currentRideId).update({ status: 'declined' });
    }
    currentRideId = null;
    currentRequestData = null;
    currentClientId = null;
    document.getElementById('requestModal').style.display = 'none';
}

function acceptRide() {
    document.getElementById('requestModal').style.display = 'none';
    document.getElementById('activeRidePanel').classList.add('active');
    
    const ridePath = currentRequestData?.helpline ? 'helplineRides/' : 'rides/';
    
    const updateData = {
        status: 'accepted',
        driverName: user.name,
        driverId: user.id,
        driverPhone: user.phone,
        driverPhoto: user.photo || '',
        carName: user.cars?.[0]?.name || 'Vehicle',
        carPlate: user.cars?.[0]?.plate || '',
        acceptedAt: Date.now()
    };
    
    database.ref(ridePath + currentRideId).update(updateData);

    // Setup chat room
    activeChatRoom = `ride_${currentRideId}`;
    
    // Send notification to client
    if (currentClientId && database) {
        database.ref(`notifications/${currentClientId}`).push({
            sender: 'driver',
            senderName: user.name,
            text: `I have accepted your ride request! I'm on my way in ${user.cars?.[0]?.name || 'my vehicle'}.`,
            type: 'ride_accepted',
            timestamp: Date.now()
        });
    }

    saveRideHistory(currentRideId, currentRequestData, 'accepted');
    simulateDrive(currentRequestData.pickup || { lat: -29.3151, lng: 27.4869 });
}

function simulateDrive(dest) {
    if (!dest || !dest.lat) dest = { lat: -29.3151, lng: 27.4869 };
    const steps = 50; // More steps for longer distances
    let currentStep = 0;
    const latDiff = (dest.lat - driverLocation.lat) / steps;
    const lngDiff = (dest.lng - driverLocation.lng) / steps;

    driveInterval = setInterval(() => {
        if(currentStep >= steps) {
            clearInterval(driveInterval);
            return;
        }
        
        driverLocation.lat += latDiff;
        driverLocation.lng += lngDiff;
        driverMarker.setLatLng([driverLocation.lat, driverLocation.lng]);
        
        const ridePath = currentRequestData?.helpline ? 'helplineRides/' : 'rides/';
        database.ref(ridePath + currentRideId).update({
            driverLocation: driverLocation
        });
        
        currentStep++;
    }, 1500); // Slower for demo
}

async function finishRide() {
    clearInterval(driveInterval);
    document.getElementById('activeRidePanel').classList.remove('active');
    
    const ridePath = currentRequestData?.helpline ? 'helplineRides/' : 'rides/';
    await database.ref(ridePath + currentRideId).update({ status: 'completed', completedAt: Date.now() });
    
    // Notify client
    if (currentClientId && database) {
        database.ref(`notifications/${currentClientId}`).push({
            sender: 'driver',
            senderName: user.name,
            text: 'Your ride has been completed. Thank you for choosing Leeto Links!',
            type: 'ride_completed',
            timestamp: Date.now()
        });
    }
    
    saveRideHistory(currentRideId, currentRequestData, 'completed');
    
    currentRideId = null;
    currentRequestData = null;
    currentClientId = null;
    alert('Ride completed successfully!');
}

function saveRideHistory(rideId, rideData, status) {
    if (!database) return;
    database.ref(`rideHistory/drivers/${user.id}/${rideId}`).set({
        ...rideData,
        status,
        recordedAt: Date.now()
    });
}

function loadRideHistory() {
    const historyDiv = document.getElementById('rideHistory');
    if (!historyDiv) return;
    
    database.ref(`rideHistory/drivers/${user.id}`).orderByChild('recordedAt').limitToLast(20).on('value', (snap) => {
        historyDiv.innerHTML = '';
        const rides = [];
        snap.forEach(child => rides.push(child.val()));
        
        if (rides.length === 0) {
            historyDiv.innerHTML = '<p style="color:var(--gray-dark); text-align:center;">No rides yet.</p>';
            return;
        }
        
        rides.reverse().forEach(ride => {
            historyDiv.innerHTML += `
                <div style="background:var(--gray-light); padding:10px; border-radius:8px; margin-bottom:8px;">
                    <strong>${ride.client?.name || 'Client'}</strong> 
                    <span style="color:${ride.status==='completed'?'var(--green)':'var(--blue)'};">${ride.status}</span><br>
                    <small>${ride.pickupName || ''} → ${ride.destinationName || ride.destination?.name || ''}</small><br>
                    <small>${new Date(ride.recordedAt || ride.timestamp).toLocaleString()}</small>
                </div>
            `;
        });
    });
}

function messageAdmin() {
    const msg = prompt("Message to Admin:");
    if (msg && msg.trim() !== '') {
        if (!database) return;
        database.ref('notifications/admin').push({
            senderId: user.id,
            senderName: user.name,
            text: msg,
            type: 'driver_msg',
            timestamp: Date.now()
        });
        alert("Message sent to Admin!");
    }
}

function showNotification(text) {
    const toast = document.createElement('div');
    toast.style.cssText = 'position:fixed; top:80px; right:20px; background:var(--black); color:white; padding:15px; border-radius:10px; z-index:200; max-width:300px;';
    toast.innerText = text;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
}

function updateCarList(cars) {
    const carListDiv = document.getElementById('myCars');
    if (!carListDiv) return;
    
    carListDiv.innerHTML = cars.map((car, i) => `
        <div style="background:var(--gray-light); padding:12px; border-radius:8px; margin-bottom:8px;">
            <strong>${car.name}</strong> (${car.plate})<br>
            <small>M${car.pricePerKm || 45}/km | ${car.seats || 4} seats</small><br>
            <button onclick="deleteCar(${i})" class="btn btn-danger" style="padding:4px 8px; font-size:0.8rem; margin-top:5px;">Remove</button>
        </div>
    `).join('');
}

window.deleteCar = async (index) => {
    if (!database) return;
    const snap = await database.ref('drivers/' + user.id + '/cars').once('value');
    const cars = snap.val() || [];
    cars.splice(index, 1);
    await database.ref('drivers/' + user.id + '/cars').set(cars);
};

window.addCar = async () => {
    const name = document.getElementById('carName')?.value.trim();
    const plate = document.getElementById('carPlate')?.value.trim();
    const price = parseFloat(document.getElementById('carPrice')?.value) || 45;
    const seats = parseInt(document.getElementById('carSeats')?.value) || 4;
    
    if (!name || !plate) return alert('Enter car name and plate');
    
    const snap = await database.ref('drivers/' + user.id + '/cars').once('value');
    const cars = snap.val() || [];
    cars.push({ name, plate, pricePerKm: price, seats });
    await database.ref('drivers/' + user.id + '/cars').set(cars);
    
    document.getElementById('carName').value = '';
    document.getElementById('carPlate').value = '';
    alert('Car added!');
};

window.updateProfile = async () => {
    const name = document.getElementById('profileName')?.value.trim();
    const phone = document.getElementById('profilePhone')?.value.trim();
    if (!name || !phone) return alert('Fill name and phone');
    
    await database.ref('drivers/' + user.id).update({ name, phone });
    user.name = name; user.phone = phone;
    session.setCurrentUser(user);
    alert('Profile updated!');
};

// CHAT FUNCTIONS
window.openChatWithClient = () => {
    if (!activeChatRoom) {
        activeChatRoom = `ride_${currentRideId}`;
    }
    document.getElementById('chatModal').style.display = 'block';
    loadChatMessages(activeChatRoom);
};

window.sendChatMessage = () => {
    const input = document.getElementById('chatInput');
    const text = input?.value.trim();
    if (!text || !activeChatRoom) return;
    
    sendMessage(activeChatRoom, user.id, user.name, text);
    
    // Also send as notification to client
    if (currentClientId && database) {
        database.ref(`notifications/${currentClientId}`).push({
            sender: 'driver',
            senderName: user.name,
            text: text,
            type: 'chat',
            timestamp: Date.now()
        });
    }
    
    input.value = '';
};

function loadChatMessages(roomId) {
    const msgDiv = document.getElementById('chatMessages');
    if (!msgDiv) return;
    
    // Clear previous
    msgDiv.innerHTML = '';
    
    database.ref(`chats/${roomId}/messages`).orderByChild('timestamp').on('child_added', (snap) => {
        const msg = snap.val();
        const isMe = msg.senderId === user.id;
        msgDiv.innerHTML += `
            <div style="text-align:${isMe?'right':'left'}; margin:5px 0;">
                <span style="background:${isMe?'var(--blue)':'var(--gray-mid)'}; color:${isMe?'white':'black'}; padding:8px 12px; border-radius:12px; display:inline-block; max-width:80%;">
                    <small style="opacity:0.7;">${msg.senderName}</small><br>${msg.text}
                </span>
            </div>
        `;
        msgDiv.scrollTop = msgDiv.scrollHeight;
    });
}

window.shareLocation = () => {
    const recipient = prompt('Share location with (admin/emergency/custom number):');
    if (!recipient) return;
    
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
            const shareId = shareLiveLocation(user.id, user.name, 'driver', 
                recipient === 'admin' ? 'admin' : recipient === 'emergency' ? 'emergency' : 'custom',
                recipient === 'admin' || recipient === 'emergency' ? recipient : recipient,
                30
            );
            
            const mapsLink = `https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`;
            alert(`Live location shared! Link: ${mapsLink}`);
        });
    }
};

// Call client
window.callClient = () => {
    if (currentRequestData?.client?.phone) {
        window.location.href = `tel:${currentRequestData.client.phone}`;
    } else {
        alert('Client phone not available');
    }
};

// SMS client
window.smsClient = () => {
    if (currentRequestData?.client?.phone) {
        const msg = prompt('Message to client:') || 'I am your driver and on my way!';
        window.location.href = `sms:${currentRequestData.client.phone}?body=${encodeURIComponent(msg)}`;
    } else {
        alert('Client phone not available');
    }
};
