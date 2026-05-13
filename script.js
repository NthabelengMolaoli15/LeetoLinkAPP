document.addEventListener('DOMContentLoaded', () => {
    // 1. Initialize Map
    // Coordinates set to Maseru since currency is Maloti (M)
    const map = L.map('map', { zoomControl: false }).setView([-29.3151, 27.4869], 14);

    // Add Carto Voyager tiles (clean, light map look)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 20
    }).addTo(map);

    // Custom Marker Icon
    const carIcon = L.divIcon({
        className: 'custom-div-icon',
        html: "<div style='background-color:#000;width:15px;height:15px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 5px rgba(0,0,0,0.5);'></div>",
        iconSize: [15, 15],
        iconAnchor: [7.5, 7.5]
    });

    // Add a marker for current location
    const userMarker = L.marker([-29.3151, 27.4869], { icon: carIcon }).addTo(map);

    // UI Elements
    const destInput = document.getElementById('destination');
    const searchCard = document.getElementById('searchCard');
    const bottomSheet = document.getElementById('bottomSheet');
    const rideOptions = document.querySelectorAll('.ride-option');
    const requestBtn = document.getElementById('requestBtn');

    // Show Bottom Sheet when destination is entered
    destInput.addEventListener('focus', () => {
        // Simulate typing a destination
        setTimeout(() => {
            searchCard.style.top = '-100%'; // Hide search card
            bottomSheet.classList.add('active'); // Show bottom sheet
            
            // Pan map slightly to make room for bottom sheet
            map.panBy([0, 150]);
        }, 1500); // Wait 1.5 seconds to simulate user input and search
    });

    // Handle Ride Selection
    rideOptions.forEach(option => {
        option.addEventListener('click', () => {
            // Remove selected class from all
            rideOptions.forEach(opt => opt.classList.remove('selected'));
            // Add to clicked
            option.classList.add('selected');
            
            // Update button text
            const rideName = option.querySelector('h4').innerText.split(' ')[0] + ' ' + option.querySelector('h4').innerText.split(' ')[1];
            requestBtn.innerText = `Confirm ${rideName}`;
        });
    });

    // Handle Request
    requestBtn.addEventListener('click', () => {
        requestBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Finding your ride...';
        
        setTimeout(() => {
            requestBtn.innerHTML = 'Driver is on the way!';
            requestBtn.style.backgroundColor = '#20c997'; // Green
        }, 2000);
    });
});
