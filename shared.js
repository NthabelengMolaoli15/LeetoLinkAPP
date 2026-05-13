// shared.js - Leeto Links Firebase Configuration & Shared Logic

// ==========================================
// 🔴 IMPORTANT: FIREBASE CONFIGURATION 🔴
// ==========================================
// To make the database work in Google Cloud, you must replace the empty strings below
// with your actual Firebase Project keys. 
// Go to console.firebase.google.com -> Create Project -> Add Web App -> Copy keys here:

const firebaseConfig = {
    apiKey: "AIzaSyD9CeNzgcfjzH-MrobZggddN-3STaEXzZY",
    authDomain: "leeto-link.firebaseapp.com",
    databaseURL: "https://leeto-link-default-rtdb.firebaseio.com",
    projectId: "leeto-link",
    storageBucket: "leeto-link.firebasestorage.app",
    messagingSenderId: "129086062257",
    appId: "1:129086062257:web:796fe23b52a03e5adfac90",
    measurementId: "G-ZVY19C4PS0"
};

// Initialize Firebase
let database;
try {
    if (firebaseConfig.apiKey !== "YOUR_API_KEY") {
        firebase.initializeApp(firebaseConfig);
        database = firebase.database();
    } else {
        console.warn("CRITICAL WARNING: Firebase Database is not connected! You must enter your Google Cloud Firebase keys in shared.js to make the app work.");
    }
} catch (e) {
    console.error("Firebase init error:", e);
}

// Local Storage for current session (who is logged in)
const session = {
    getCurrentUser: () => JSON.parse(localStorage.getItem('currentUser')),
    setCurrentUser: (user) => localStorage.setItem('currentUser', JSON.stringify(user)),
    logout: () => {
        localStorage.removeItem('currentUser');
        window.location.href = 'index.html';
    }
};

function logout() {
    session.logout();
}

function triggerSOS(role, location) {
    alert(`[SOS EMERGENCY] Calling Police!\nRole: ${role}\nLocation: ${location.lat}, ${location.lng}\nLive Tracking Sent to Authorities.`);
    if (database) {
        database.ref('sos_alerts').push({
            role: role,
            lat: location.lat,
            lng: location.lng,
            timestamp: Date.now()
        });
    }
}

// Utility to convert file to base64
const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
    });
};

// ==========================================
// 🆕 HELPLINE FEATURE - NEW DATA MODELS 🆕
// ==========================================
// Drivers now store cars array:
// {
//   id: "123",
//   name: "John Doe",
//   phone: "123456",
//   cars: [
//     { name: "Toyota Corolla", plate: "ABC 123LS", pricePerKm: 45, seats: 4 },
//     { name: "Toyota Quantum", plate: "DEF 456LS", pricePerKm: 60, seats: 14 }
//   ],
//   status: "approved",
//   online: true,  // Set by driver app
//   location: {lat, lng}
// }

// Helpline flow:
// 1. Client sends /helplineRequests/{id} 
// 2. Admin sees, queries online drivers, sends car options back
// 3. Client selects, messages/calls driver
// 4. Creates /helplineRides/{id} like normal rides but tagged "helpline"

function notifyHelplineAlert(message) {
    if (database) {
        database.ref('notifications/admin/helpline').push({
            type: 'helpline_request',
            message: message,
            timestamp: Date.now()
        });
    }
}

// ==========================================
// 📍 DISTANCE & LOCATION UTILITIES
// ==========================================
function getDistanceFromLatLngInKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = deg2rad(lat2 - lat1);
    const dLng = deg2rad(lng2 - lng1);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function deg2rad(deg) { return deg * (Math.PI/180); }

function estimatePrice(distanceKm, pricePerKm) {
    const baseFare = 15;
    return Math.round(baseFare + (distanceKm * pricePerKm));
}

// ==========================================
// 💬 CHAT SYSTEM
// ==========================================
function sendMessage(chatRoomId, senderId, senderName, text, type = 'text') {
    if (!database) return Promise.reject('No database');
    return database.ref(`chats/${chatRoomId}/messages`).push({
        senderId, senderName, text, type,
        timestamp: Date.now(),
        read: false
    });
}

function listenToChat(chatRoomId, callback) {
    if (!database) return;
    database.ref(`chats/${chatRoomId}/messages`).orderByChild('timestamp').on('child_added', (snap) => {
        callback(snap.val());
    });
}

// ==========================================
// 📱 EMERGENCY / LIVE LOCATION SHARE
// ==========================================
function shareLiveLocation(userId, userName, role, recipientType, recipientId, durationMinutes = 30) {
    if (!database) return;
    const shareRef = database.ref('liveShares').push();
    shareRef.set({
        userId, userName, role,
        recipientType, // 'admin', 'emergency', 'custom'
        recipientId,
        expiry: Date.now() + (durationMinutes * 60 * 1000),
        active: true,
        timestamp: Date.now()
    });
    
    // Update location every 10 seconds
    const interval = setInterval(() => {
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(pos => {
                shareRef.update({
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    lastUpdate: Date.now()
                });
            });
        }
    }, 10000);
    
    // Auto stop
    setTimeout(() => {
        clearInterval(interval);
        shareRef.update({ active: false });
    }, durationMinutes * 60 * 1000);
    
    return shareRef.key;
}

// ==========================================
// 📞 PHONE / SMS HELPERS
// ==========================================
function makePhoneCall(phoneNumber) {
    window.location.href = `tel:${phoneNumber}`;
}

function sendSMS(phoneNumber, message) {
    window.location.href = `sms:${phoneNumber}?body=${encodeURIComponent(message)}`;
}
