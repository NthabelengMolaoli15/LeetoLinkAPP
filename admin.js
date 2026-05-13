const user = session.getCurrentUser();
if(!user || user.role !== 'admin') window.location.href = 'index.html';

let driversCache = [];
let currentHelplineReq = null;

document.addEventListener('DOMContentLoaded', () => {
    if (!database) {
        logEvent("<strong style='color:red;'>ERROR: Database not connected!</strong>");
        return;
    }

    // Load drivers
    database.ref('drivers').on('value', (snapshot) => {
        driversCache = [];
        const pendingDiv = document.getElementById('pendingDrivers');
        const activeDiv = document.getElementById('activeDrivers');
        pendingDiv.innerHTML = '';
        activeDiv.innerHTML = '';
        
        snapshot.forEach(child => {
            const d = child.val();
            d._key = child.key;
            driversCache.push(d);
            
            const photoSrc = d.photo || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23ccc"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>';
            const onlineStatus = d.online ? '<span style="color:var(--green);">🟢 Online</span>' : '<span style="color:var(--gray-dark);">⚪ Offline</span>';
            const carsInfo = d.cars && d.cars.length > 0 ? d.cars.map(c => `${c.name} (${c.plate})`).join(', ') : 'No cars';
            const locText = d.location ? `📍 ${d.location.lat.toFixed(4)}, ${d.location.lng.toFixed(4)}` : '';
            
            const card = `
                <div style="display:flex; justify-content:space-between; align-items:center; padding: 15px; background: var(--gray-light); margin-bottom: 10px; border-radius: 8px;">
                    <div style="display:flex; align-items:center; gap: 15px;">
                        <img src="${photoSrc}" style="width:50px; height:50px; border-radius:50%; object-fit:cover; border: 2px solid var(--white);">
                        <div>
                            <strong style="font-size:1.1rem;">${d.name}</strong><br>
                            <small style="color:var(--gray-dark);">${d.phone} | ${carsInfo}</small><br>
                            <small>${locText}</small>
                        </div>
                    </div>
                    <div>
                        ${onlineStatus}<br><br>
                        ${d.status === 'pending' ? 
                            `<button class="btn btn-primary" onclick="approveDriver('${d.id}')">Approve</button>` : 
                            `<span style="color: var(--green); font-weight:600; margin-right:15px;">Approved ✓</span>
                             <button class="btn btn-outline" onclick="openChat('driver_${d.id}', '${d.name}')">Chat</button>`}
                    </div>
                </div>
            `;
            if(d.status === 'pending') pendingDiv.innerHTML += card;
            else activeDiv.innerHTML += card;
        });
        
        if(pendingDiv.innerHTML === '') pendingDiv.innerHTML = '<p style="color:var(--gray-dark);">No pending applications.</p>';
        if(activeDiv.innerHTML === '') activeDiv.innerHTML = '<p style="color:var(--gray-dark);">No approved drivers yet.</p>';
    });

    // Listen to Rides
    database.ref('rides').on('child_added', (snapshot) => {
        const ride = snapshot.val();
        logEvent(`🚕 Ride to <strong>${ride.destination?.name || ride.destinationName}</strong> by ${ride.client?.name || 'Unknown'}`);
        
        database.ref('rides/' + snapshot.key).on('value', (snap) => {
            const updated = snap.val();
            if(!updated) return;
            if(updated.status === 'accepted') logEvent(`✅ Driver <strong>${updated.driverName}</strong> accepted ride`);
            if(updated.status === 'completed') logEvent(`🏁 Ride completed by ${updated.driverName}`);
        });
    });

    // SOS Alerts
    database.ref('sos_alerts').on('child_added', (snapshot) => {
        const sos = snapshot.val();
        logEvent(`<strong style="color:red; font-size:1.1rem;">🚨 SOS: ${sos.role} at ${sos.lat?.toFixed(4)}, ${sos.lng?.toFixed(4)}</strong>`);
    });

    // Driver messages
    database.ref('notifications/admin').on('child_added', (snapshot) => {
        const msg = snapshot.val();
        logEvent(`<strong style="color:var(--blue);">💬 From ${msg.senderName}:</strong> ${msg.text}`);
    });

    // Helpline Requests
    database.ref('helplineRequests').orderByChild('status').equalTo('pending').on('value', (snapshot) => {
        const reqDiv = document.getElementById('helplineRequests');
        reqDiv.innerHTML = '';
        let hasRequests = false;
        
        snapshot.forEach(childSnap => {
            const req = childSnap.val();
            hasRequests = true;
            const reqId = childSnap.key;
            const card = `
                <div style="background: var(--white); padding: 20px; border-radius: 10px; margin-bottom: 15px; box-shadow: 0 2px 10px rgba(0,0,0,0.05);">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom: 15px;">
                        <div>
                            <strong>${req.client?.name || 'Unknown'}</strong> 
                            <small style="color:var(--gray-dark);">${req.client?.phone || 'N/A'}</small>
                        </div>
                        <span style="background: var(--blue); color:white; padding: 4px 12px; border-radius: 20px; font-size:0.8rem;">${new Date(req.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p><strong>📍 Pickup:</strong> ${req.pickupName}</p>
                    <p><strong>📍 Dest:</strong> ${req.destinationName}</p>
                    <p><strong>💳 Payment:</strong> ${req.payment}</p>
                    <button class="btn btn-primary" onclick="findNearestCars('${reqId}', '${req.pickupName}', '${req.destinationName}')" style="width:100%; margin-top:10px;">
                        🔍 Find Available Cars (Smart Match)
                    </button>
                </div>
            `;
            reqDiv.innerHTML += card;
        });
        
        if (!hasRequests) {
            reqDiv.innerHTML = '<p style="color:var(--gray-dark); text-align:center; padding:40px;">No pending helpline requests.</p>';
        }
    });

    // Live location shares
    database.ref('liveShares').orderByChild('active').equalTo(true).on('value', (snapshot) => {
        snapshot.forEach(child => {
            const share = child.val();
            if (share.recipientType === 'admin') {
                logEvent(`📍 LIVE: ${share.userName} (${share.role}) sharing location → <a href="https://maps.google.com/?q=${share.lat},${share.lng}" target="_blank">View Map</a>`);
            }
        });
    });
});

// Smart car matching with distance calculation
window.findNearestCars = async (reqId, pickupName, destName) => {
    currentHelplineReq = { reqId, pickupName, destName };
    
    // Geocode pickup to get lat/lng (simplified - using default if fails)
    let pickupLat = -29.3151, pickupLng = 27.4869;
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(pickupName)}`);
        const data = await res.json();
        if (data && data[0]) {
            pickupLat = parseFloat(data[0].lat);
            pickupLng = parseFloat(data[0].lon);
        }
    } catch(e) { console.log('Geocode failed, using default'); }

    // Filter online drivers with location and cars
    const eligibleDrivers = driversCache.filter(d => 
        d.status === 'approved' && 
        d.online === true &&
        d.cars && d.cars.length > 0 &&
        d.location && d.location.lat && d.location.lng
    );

    if (eligibleDrivers.length === 0) {
        alert('No online drivers with cars and GPS location found. Ask drivers to go online and enable location.');
        return;
    }

    // Calculate distances and build car list
    const carsWithDistance = [];
    eligibleDrivers.forEach(driver => {
        const dist = getDistanceFromLatLngInKm(
            pickupLat, pickupLng,
            driver.location.lat, driver.location.lng
        );
        
        driver.cars.forEach(car => {
            const estPrice = estimatePrice(dist, car.pricePerKm || 45);
            carsWithDistance.push({
                name: car.name,
                plate: car.plate,
                price: `~M${estPrice}`,
                distance: dist.toFixed(1),
                driverName: driver.name,
                phone: driver.phone,
                driverId: driver.id,
                photo: driver.photo || '',
                directionMatch: 'Near pickup' // Simplified
            });
        });
    });

    // Sort by distance (closest first)
    carsWithDistance.sort((a, b) => parseFloat(a.distance) - parseFloat(b.distance));

    // Send top 5 to client
    await database.ref(`helplineResponses/${reqId}`).set({
        cars: carsWithDistance.slice(0, 5),
        pickup: pickupName,
        dest: destName,
        timestamp: Date.now()
    });

    // Also update request status
    await database.ref(`helplineRequests/${reqId}`).update({ status: 'processed' });

    logEvent(`📞 Smart Match: Found ${carsWithDistance.length} cars near ${pickupName}, sent top 5`);
    alert(`Found ${carsWithDistance.length} available cars! Top 5 (closest) sent to client.`);
};

async function approveDriver(id) {
    if (!database) return;
    await database.ref('drivers/' + id).update({ status: 'approved' });
    logEvent(`Approved driver ID: ${id}`);
}

window.openChat = (roomId, name) => {
    const msg = prompt(`Message to ${name}:`);
    if (msg && msg.trim()) {
        sendMessage(roomId, 'admin', 'Admin', msg);
        logEvent(`Sent msg to ${name}`);
    }
};

function logEvent(msg) {
    const logs = document.getElementById('systemLogs');
    logs.innerHTML = `<div style="margin-bottom:8px; border-bottom:1px solid #ddd; padding-bottom:4px;">[${new Date().toLocaleTimeString()}] ${msg}</div>` + logs.innerHTML;
}
