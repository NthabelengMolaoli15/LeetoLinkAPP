const user = session.getCurrentUser();
if(!user || user.role !== 'client') window.location.href = 'index.html';

let map, driverMarker, pickupMarker, destMarker;
let clientLocation = { lat: -29.3151, lng: 27.4869 };
let pickupLocation = null;
let destinationLocation = null;
let destinationName = '';
let currentRideId = null;
let isOfflineMode = false;
let currentHelplineId = null;
let activeChatRoom = null;
let currentRideListener = null;
let selectingPickup = false;
let selectingDest = false;

document.addEventListener('DOMContentLoaded', async () => {
    // ========== OFFLINE MODE ==========
    window.toggleOfflineMode = () => {
        isOfflineMode = !isOfflineMode;
        const toggleBtn = document.getElementById('offlineToggle');
        document.getElementById('mapIcon').style.display = isOfflineMode ? 'none' : 'inline';
        document.getElementById('phoneIcon').style.display = isOfflineMode ? 'inline' : 'none';
        toggleBtn.style.background = isOfflineMode ? 'var(--blue)' : 'var(--gray-mid)';
        
        if (isOfflineMode) {
            document.getElementById('searchCard').style.display = 'none';
            document.getElementById('helplineModal').style.display = 'block';
        } else {
            document.getElementById('searchCard').style.display = 'block';
            closeHelplineModal();
        }
    };

    window.closeHelplineModal = () => {
        document.getElementById('helplineModal').style.display = 'none';
    };

    window.sendHelplineRequest = async () => {
        if (!database) return alert('Database not connected!');
        const pickup = document.getElementById('helplinePickup').value.trim();
        const dest = document.getElementById('helplineDest').value.trim();
        const payment = document.getElementById('helplinePayment').value;
        if (!pickup || !dest) return alert('Enter pickup and destination.');

        const reqRef = database.ref('helplineRequests').push();
        currentHelplineId = reqRef.key;
        await reqRef.set({
            client: user,
            pickupName: pickup,
            destinationName: dest,
            payment: payment,
            status: 'pending',
            timestamp: Date.now()
        });

        notifyHelplineAlert(`New helpline request from ${user.name}: ${pickup} → ${dest}`);
        alert('Request sent to desk helpline! Admin will respond with available cars.');
        closeHelplineModal();

        database.ref(`helplineResponses/${currentHelplineId}`).on('value', (snap) => {
            const resp = snap.val();
            if (resp && resp.cars) {
                showHelplineCars(resp);
            }
        });
    };

    window.showHelplineCars = (resp) => {
        document.getElementById('helplineRespIntro').innerHTML = `Admin found ${resp.cars.length} cars for ${resp.pickup} → ${resp.dest}:`;
        const optionsDiv = document.getElementById('carOptions');
        optionsDiv.innerHTML = resp.cars.map((car, i) => `
            <div style="background: var(--gray-light); padding: 15px; border-radius: 8px; margin-bottom: 10px;">
                <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 10px;">
                    <img src="${car.photo || 'https://via.placeholder.com/50'}" style="width:50px; height:50px; border-radius:50%; object-fit:cover;">
                    <div>
                        <strong>${car.driverName}</strong><br>
                        <small style="color:var(--gray-dark);">${car.name} (${car.plate})</small>
                    </div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="font-weight:600; color:var(--blue);">${car.price}</span>
                    <span style="color:var(--gray-dark);">📍 ${car.distance}km away</span>
                </div>
                <div style="display: flex; gap: 8px;">
                    <a href="tel:${car.phone}" class="btn btn-success" style="flex:1; padding: 8px; font-size: 0.9rem; text-align:center; text-decoration:none;"><i class="fa-solid fa-phone"></i> Call</a>
                    <button onclick="messageDriver('${car.driverId}', '${car.driverName}', '${car.phone}')" class="btn btn-primary" style="flex:1; padding: 8px; font-size: 0.9rem;"><i class="fa-solid fa-message"></i> Message</button>
                </div>
        `).join('');
        document.getElementById('helplineResponseModal').style.display = 'block';
    };

    window.closeHelplineResponse = () => {
        document.getElementById('helplineResponseModal').style.display = 'none';
    };

    window.messageDriver = (driverId, driverName, phone) => {
        const action = confirm(`Contact ${driverName}:\n• OK = Send in-app message\n• Cancel = Open SMS`);
        if (action) {
            const msg = prompt(`Message to ${driverName}:`);
            if (msg && database) {
                database.ref(`notifications/${driverId}`).push({
                    sender: 'client',
                    senderName: user.name,
                    text: `Ride request from ${user.name}: ${msg}`,
                    timestamp: Date.now()
                });
                
                const roomId = `client_${user.id}_driver_${driverId}`;
                sendMessage(roomId, user.id, user.name, msg);
                
                alert('Message sent! Driver will respond.');
            }
        } else {
            sendSMS(phone, `Hi ${driverName}, I'm ${user.name} requesting a ride.`);
        }
    };

    // ========== MAP SETUP - FULL COUNTRY ==========
    // Center on Lesotho, zoomed out to show whole country
    map = L.map('map', { zoomControl: false }).setView([-29.6, 28.3], 8);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png').addTo(map);

    // Click on map to select locations
    map.on('click', async (e) => {
        const lat = e.latlng.lat;
        const lng = e.latlng.lng;
        
        if (selectingPickup) {
            pickupLocation = { lat, lng };
            if (pickupMarker) map.removeLayer(pickupMarker);
            
            const pickupIcon = L.divIcon({
                className: 'custom-div-icon',
                html: "<div style='background-color:var(--green);width:20px;height:20px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 10px rgba(32,201,151,0.7);'></div>",
                iconSize: [20, 20]
            });
            pickupMarker = L.marker([lat, lng], { icon: pickupIcon }).addTo(map);
            
            // Reverse geocode
            try {
                const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
                const data = await res.json();
                const name = data.display_name.split(',')[0];
                document.getElementById('pickup').value = name;
                pickupLocation.name = name;
            } catch(e) {
                document.getElementById('pickup').value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            }
            
            selectingPickup = false;
            document.getElementById('pickup').style.border = 'none';
            showStatus('✅ Pickup point set! Now click "Set Destination" and tap on map', 'success');
        }
        
        if (selectingDest) {
            destinationLocation = { lat, lng };
            if (destMarker) map.removeLayer(destMarker);
            
            const destIcon = L.divIcon({
                className: 'custom-div-icon',
                html: "<div style='background-color:var(--red);width:20px;height:20px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 10px rgba(230,57,70,0.7);'></div>",
                iconSize: [20, 20]
            });
            destMarker = L.marker([lat, lng], { icon: destIcon }).addTo(map);
            
            // Reverse geocode
            try {
                const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
                const data = await res.json();
                const name = data.display_name.split(',')[0];
                document.getElementById('destination').value = name;
                destinationName = name;
                destinationLocation.name = name;
            } catch(e) {
                document.getElementById('destination').value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
                destinationName = document.getElementById('destination').value;
            }
            
            selectingDest = false;
            document.getElementById('destination').style.border = 'none';
            showStatus('✅ Destination set! Ready to book', 'success');
            
            // Show bottom sheet
            if (pickupLocation) {
                document.getElementById('searchCard').style.top = '-100%'; 
                document.getElementById('bottomSheet').classList.add('active');
            }
        }
    });

    // GPS - just for centering, not forcing location
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
            clientLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            // Don't auto-set pickup, just show user location
            const userIcon = L.divIcon({
                className: 'custom-div-icon',
                html: "<div style='background-color:var(--blue);width:12px;height:12px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 5px rgba(39,110,241,0.5);'></div>",
                iconSize: [12, 12]
            });
            L.marker([clientLocation.lat, clientLocation.lng], { icon: userIcon }).addTo(map);
        }, () => {
            // No GPS - user can still click anywhere
        });
    }

    // ========== PICKUP/DESTINATION BUTTONS ==========
    window.startSelectPickup = () => {
        selectingPickup = true;
        selectingDest = false;
        document.getElementById('pickup').style.border = '2px solid var(--green)';
        showStatus('📍 Tap anywhere on the map to set your pickup point', 'info');
    };

    window.startSelectDestination = () => {
        selectingDest = true;
        selectingPickup = false;
        document.getElementById('destination').style.border = '2px solid var(--red)';
        showStatus('📍 Tap anywhere on the map to set your destination', 'info');
    };

    // ========== RIDE REQUEST ==========
    const destInput = document.getElementById('destination');
    const searchCard = document.getElementById('searchCard');
    const bottomSheet = document.getElementById('bottomSheet');
    const requestBtn = document.getElementById('requestBtn');
    const paymentMethod = document.getElementById('paymentMethod');

    requestBtn.addEventListener('click', async () => {
        if(currentRideId) {
            const reset = confirm('You already have an active ride request. Cancel it and book new?');
            if(reset) {
                if(currentRideListener) database.ref('rides/' + currentRideId).off('value', currentRideListener);
                await database.ref('rides/' + currentRideId).update({ status: 'cancelled' });
                currentRideId = null;
                currentRideListener = null;
            } else {
                return;
            }
        }
        
        if (!database) return alert('Database not connected! Check shared.js');
        
        if (!pickupLocation) {
            alert('Please set your pickup point first! Tap "Set Pickup" then click on map.');
            return;
        }
        if (!destinationLocation) {
            alert('Please set your destination! Tap "Set Destination" then click on map.');
            return;
        }

        requestBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Finding Driver...';
        requestBtn.disabled = true;
        
        try {
            const newRideRef = database.ref('rides').push();
            currentRideId = newRideRef.key;

            const rideData = {
                client: {
                    id: user.id,
                    name: user.name,
                    phone: user.phone,
                    photo: user.photo || ''
                },
                pickup: pickupLocation,
                pickupName: pickupLocation.name || `${pickupLocation.lat.toFixed(4)}, ${pickupLocation.lng.toFixed(4)}`,
                destination: destinationLocation,
                destinationName: destinationLocation.name || `${destinationLocation.lat.toFixed(4)}, ${destinationLocation.lng.toFixed(4)}`,
                payment: paymentMethod.value,
                status: 'requested',
                timestamp: Date.now()
            };
            
            console.log('Creating ride:', rideData);
            await newRideRef.set(rideData);

            showStatus('📍 Finding nearest driver...', 'info');
            requestBtn.innerHTML = '<i class="fa-solid fa-clock"></i> Waiting for driver...';
            
            currentRideListener = database.ref('rides/' + currentRideId).on('value', (snapshot) => {
                const rideData = snapshot.val();
                if (!rideData) return;

                console.log('Ride update:', rideData.status);
                
                if (rideData.status === 'accepted') {
                    showAcceptedRidePanel(rideData);
                    showStatus(`🚗 ${rideData.driverName} accepted! On the way.`, 'success');
                }
                
                if (rideData.status === 'declined') {
                    showStatus('Driver declined. Finding another...', 'info');
                }
                
                if (rideData.driverLocation) {
                    updateDriverMarker(rideData.driverLocation, rideData);
                }
                
                if (rideData.status === 'completed') {
                    alert('✅ Ride completed!');
                    saveRideHistory(currentRideId, rideData);
                    database.ref('rides/' + currentRideId).off('value', currentRideListener);
                    currentRideId = null;
                    currentRideListener = null;
                    setTimeout(() => window.location.reload(), 1500);
                }
                
                if (rideData.status === 'cancelled') {
                    showStatus('Ride cancelled', 'info');
                    database.ref('rides/' + currentRideId).off('value', currentRideListener);
                    currentRideId = null;
                    currentRideListener = null;
                    requestBtn.innerHTML = 'Confirm Leeto X';
                    requestBtn.disabled = false;
                }
            });
        } catch(err) {
            console.error('Booking error:', err);
            alert('Booking failed: ' + err.message);
            requestBtn.innerHTML = 'Confirm Leeto X';
            requestBtn.disabled = false;
            currentRideId = null;
        }
    });

    // ========== RIDE HISTORY ==========
    loadRideHistory();
});

// ========== DRIVER TRACKING ==========
function updateDriverMarker(loc, rideData) {
    if (!driverMarker) {
        const carIcon = L.divIcon({
            className: 'custom-div-icon',
            html: "<div style='font-size:32px;'>🚕</div>",
            iconSize: [32, 32]
        });
        driverMarker = L.marker([loc.lat, loc.lng], { icon: carIcon }).addTo(map);
    } else {
        driverMarker.setLatLng([loc.lat, loc.lng]);
    }
    
    // Fit bounds to show both pickup and driver
    if (pickupLocation) {
        const group = new L.featureGroup([driverMarker, L.marker([pickupLocation.lat, pickupLocation.lng])]);
        map.fitBounds(group.getBounds().pad(0.2));
    }
    
    const dist = getDistanceFromLatLngInKm(pickupLocation?.lat || clientLocation.lat, pickupLocation?.lng || clientLocation.lng, loc.lat, loc.lng);
    const eta = Math.round(dist * 3);
    
    document.getElementById('driverDistance').innerText = `${dist.toFixed(1)} km away`;
    document.getElementById('driverEta').innerText = `~${eta} min`;
}

function showAcceptedRidePanel(rideData) {
    document.getElementById('bottomSheet').classList.remove('active');
    const panel = document.getElementById('acceptedRidePanel');
    panel.classList.add('active');
    
    document.getElementById('driverName').innerText = rideData.driverName || 'Driver';
    document.getElementById('driverCar').innerText = `${rideData.carName || 'Vehicle'} ${rideData.carPlate ? '(' + rideData.carPlate + ')' : ''}`;
    document.getElementById('driverPhoto').src = rideData.driverPhoto || 'https://via.placeholder.com/60';
    document.getElementById('driverPhone').href = `tel:${rideData.driverPhone || ''}`;
    
    activeChatRoom = `ride_${currentRideId}`;
    listenToChat(activeChatRoom, (msg) => {
        const chatDiv = document.getElementById('rideChatMessages');
        if (chatDiv) {
            const isMe = msg.senderId === user.id;
            chatDiv.innerHTML += `
                <div style="text-align:${isMe?'right':'left'}; margin:4px 0;">
                    <span style="background:${isMe?'var(--blue)':'var(--gray-mid)'}; color:${isMe?'white':'black'}; padding:6px 10px; border-radius:10px; font-size:0.85rem;">${msg.text}</span>
                </div>
            `;
        }
    });
}

// ========== PROFILE ==========
window.showProfileModal = () => {
    document.getElementById('profileModal').style.display = 'flex';
    document.getElementById('profileName').value = user.name || '';
    document.getElementById('profilePhone').value = user.phone || '';
};

window.hideProfileModal = () => {
    document.getElementById('profileModal').style.display = 'none';
};

window.updateProfile = async () => {
    const name = document.getElementById('profileName').value.trim();
    const phone = document.getElementById('profilePhone').value.trim();
    if (!name || !phone) return alert('Fill all fields');
    
    await database.ref('users/' + user.id).update({ name, phone });
    user.name = name; user.phone = phone;
    session.setCurrentUser(user);
    alert('Profile updated!');
};

// ========== CHAT ==========
window.showChatModal = () => {
    document.getElementById('chatModal').style.display = 'flex';
};

window.hideChatModal = () => {
    document.getElementById('chatModal').style.display = 'none';
};

window.sendRideChat = () => {
    const input = document.getElementById('rideChatInput');
    const text = input?.value.trim();
    if (!text || !activeChatRoom) return;
    sendMessage(activeChatRoom, user.id, user.name, text);
    input.value = '';
};

// ========== RIDE HISTORY ==========
function saveRideHistory(rideId, rideData) {
    if (!database) return;
    database.ref(`rideHistory/users/${user.id}/${rideId}`).set({
        ...rideData,
        recordedAt: Date.now()
    });
}

function loadRideHistory() {
    if (!database) return;
    const historyDiv = document.getElementById('rideHistory');
    if (!historyDiv) return;
    
    database.ref(`rideHistory/users/${user.id}`).orderByChild('recordedAt').limitToLast(20).on('value', (snap) => {
        historyDiv.innerHTML = '';
        const rides = [];
        snap.forEach(child => rides.push(child.val()));
        
        if (rides.length === 0) {
            historyDiv.innerHTML = '<p style="color:var(--gray-dark); text-align:center;">No rides yet.</p>';
            return;
        }
        
        rides.reverse().forEach(ride => {
            historyDiv.innerHTML += `
                <div style="background:var(--gray-light); padding:12px; border-radius:8px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between;">
                        <strong>${ride.driverName || 'Driver'}</strong>
                        <span style="color:var(--green);">${ride.payment || 'Cash'}</span>
                    </div>
                    <small>${ride.pickupName || ''} → ${ride.destinationName || ride.destination?.name || ''}</small><br>
                    <small style="color:var(--gray-dark);">${new Date(ride.recordedAt || ride.timestamp).toLocaleString()}</small>
                </div>
            `;
        });
    });
}

window.showHistoryModal = () => {
    document.getElementById('historyModal').style.display = 'flex';
};

window.hideHistoryModal = () => {
    document.getElementById('historyModal').style.display = 'none';
};

// ========== EMERGENCY & LOCATION SHARE ==========
window.shareMyLocation = () => {
    const recipient = prompt('Share live location with:\n• Type "admin" for admin\n• Type "emergency" for emergency services\n• Type a phone number to share via SMS');
    if (!recipient) return;
    
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            const mapsLink = `https://maps.google.com/?q=${lat},${lng}`;
            
            if (recipient === 'admin') {
                shareLiveLocation(user.id, user.name, 'client', 'admin', 'admin', 30);
                alert('Live location shared with Admin for 30 minutes!');
            } else if (recipient === 'emergency') {
                shareLiveLocation(user.id, user.name, 'client', 'emergency', 'emergency', 60);
                alert('Live location shared with Emergency Services for 60 minutes!');
            } else {
                sendSMS(recipient, `EMERGENCY: ${user.name} sharing location: ${mapsLink}`);
            }
        });
    }
};

// ========== UI HELPERS ==========
function showStatus(msg, type) {
    const statusDiv = document.getElementById('statusBar');
    if (statusDiv) {
        statusDiv.innerText = msg;
        statusDiv.style.background = type === 'success' ? 'var(--green)' : 'var(--blue)';
        statusDiv.style.display = 'block';
        setTimeout(() => statusDiv.style.display = 'none', 5000);
    }
}
