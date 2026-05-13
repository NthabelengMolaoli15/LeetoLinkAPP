// auth.js - Fully working register/login with Firebase
let currentRole = '';
let isRegistering = false;

window.showForm = function(role) {
    currentRole = role;
    document.getElementById('portalSelect').style.display = 'none';
    document.getElementById('authForm').style.display = 'block';
    document.getElementById('formTitle').innerText = role.charAt(0).toUpperCase() + role.slice(1) + ' Login';
    isRegistering = false;
    updateUI();
};

window.goBack = function() {
    document.getElementById('portalSelect').style.display = 'flex';
    document.getElementById('authForm').style.display = 'none';
};

function updateUI() {
    document.getElementById('registerFields').style.display = isRegistering ? 'block' : 'none';
    document.getElementById('submitAuth').innerText = isRegistering ? 'Register' : 'Login';
    document.getElementById('toggleMode').innerText = isRegistering ? 'Login' : 'Register';
    document.getElementById('toggleMode').style.cursor = 'pointer';
    
    const phoneInput = document.getElementById('phone');
    if (currentRole === 'admin') {
        document.getElementById('toggleMode').style.display = 'none';
        phoneInput.placeholder = 'Username (admin)';
    } else {
        document.getElementById('toggleMode').style.display = 'block';
        phoneInput.placeholder = 'Phone Number';
    }
}

window.toggleRegister = function() {
    isRegistering = !isRegistering;
    updateUI();
};

document.addEventListener('DOMContentLoaded', function() {
    // Toggle register/login
    document.getElementById('toggleMode').onclick = toggleRegister;
    
    // Submit handler
    document.getElementById('submitAuth').onclick = async function() {
        const phone = document.getElementById('phone').value.trim();
        const password = document.getElementById('password').value.trim();
        
        console.log('Auth attempt:', phone, password, currentRole, isRegistering);
        
        if (currentRole === 'admin') {
            if (phone === 'admin' && password === 'admin') {
                session.setCurrentUser({ role: 'admin', name: 'System Admin' });
                window.location.href = 'admin.html';
            } else {
                alert('Admin: admin/admin');
            }
            return;
        }

        if (!database) {
            alert('Firebase not ready. Refresh page.');
            return;
        }

        const table = currentRole === 'client' ? 'users' : 'drivers';
        
        if (isRegistering) {
            const name = document.getElementById('name').value.trim();
            if (!name || !phone || !password) {
                alert('Fill all fields');
                return;
            }
            
            try {
                const snapshot = await database.ref(table).orderByChild('phone').equalTo(phone).once('value');
                if (snapshot.exists()) {
                    alert('Phone registered. Login instead.');
                    isRegistering = false;
                    updateUI();
                    return;
                }
                
                const userData = {
                    id: Date.now().toString(),
                    phone,
                    password,
                    name,
                    role: currentRole,
                    timestamp: Date.now()
                };
                if (currentRole === 'driver') {
                    userData.status = 'pending';
                    userData.cars = [];
                }
                
                await database.ref(table).child(userData.id).set(userData);
                alert('✅ Registered! Toggle to Login.');
                isRegistering = false;
                updateUI();
            } catch (e) {
                console.error('Register error:', e);
                alert('Register failed. Check console.');
            }
        } else {
            // Login
            if (!phone || !password) {
                alert('Enter phone & password');
                return;
            }
            
            try {
                const snapshot = await database.ref(table).orderByChild('phone').equalTo(phone).once('value');
                if (!snapshot.exists()) {
                    alert('No account found. Register first.');
                    return;
                }
                
                let userFound = null;
                snapshot.forEach((child) => {
                    const user = child.val();
                    if (user.password === password) {
                        userFound = user;
                    }
                });
                
                if (userFound) {
                    if (currentRole === 'driver' && userFound.status === 'pending') {
                        alert('Driver approval pending.');
                        return;
                    }
                    session.setCurrentUser(userFound);
                    window.location.href = currentRole === 'client' ? 'client.html' : 'driver.html';
                } else {
                    alert('❌ Wrong password');
                }
            } catch (e) {
                console.error('Login error:', e);
                alert('Login failed. Check console.');
            }
        }
    };
    
    console.log('Auth ready');
});
