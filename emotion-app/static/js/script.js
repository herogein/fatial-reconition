// static/js/script.js

// Global state
const AppState = {
    currentUser: null,
    currentEmotion: null,
    emotionChart: null,
    cameraActive: true,
    autoRecognitionInterval: null,
    recognitionInterval: 10000,
    settings: {
        autoRecognition: true,
        showSuggestions: true
    }
};

// DOM Elements
const elements = {
    videoFeed: document.getElementById('video-feed'),
    cameraToggle: document.getElementById('camera-toggle'),
    userInfoContainer: document.getElementById('user-info-container'),
    noUserInfo: document.getElementById('no-user-info'),
    userInfo: document.getElementById('user-info'),
    userName: document.getElementById('user-name'),
    userConfidence: document.getElementById('user-confidence'),
    lastSeen: document.getElementById('last-seen'),
    userAvatarLarge: document.getElementById('user-avatar-large'),
    currentUserDisplay: document.getElementById('current-user-display'),
    currentUserName: document.getElementById('current-user-name'),
    currentUserAvatar: document.getElementById('current-user-avatar'),
    
    emotionDetectionContainer: document.getElementById('emotion-detection-container'),
    noEmotionDetected: document.getElementById('no-emotion-detected'),
    emotionDetected: document.getElementById('emotion-detected'),
    emotionIconLarge: document.getElementById('emotion-icon-large'),
    emotionTitle: document.getElementById('emotion-title'),
    emotionConfidenceBar: document.getElementById('emotion-confidence-bar'),
    emotionConfidenceText: document.getElementById('emotion-confidence-text'),
    
    suggestionsContainer: document.getElementById('suggestions-container'),
    suggestionsList: document.getElementById('suggestions-list'),
    
    registrationModal: document.getElementById('registration-modal'),
    registerName: document.getElementById('register-name'),
    registrationStatus: document.getElementById('registration-status'),
    
    historyContainer: document.getElementById('history-container'),
    timeFilter: document.getElementById('time-filter'),
    exportBtn: document.getElementById('export-btn'),
    
    settingsAutoRecognition: document.getElementById('auto-recognition'),
    settingsShowSuggestions: document.getElementById('show-suggestions'),
    
    notificationContainer: document.getElementById('notification-container'),
    loadingOverlay: document.getElementById('loading-overlay')
};

// Emotion configuration
const EmotionConfig = {
    icons: {
        'Angry': '😠',
        'Disgust': '🤢',
        'Fear': '😨',
        'Happy': '😊',
        'Sad': '😢',
        'Surprise': '😲',
        'Neutral': '😐'
    },
    colors: {
        'Angry': '#FF6B6B',
        'Disgust': '#51CF66',
        'Fear': '#339AF0',
        'Happy': '#FFD43B',
        'Sad': '#748FFC',
        'Surprise': '#CC5DE8',
        'Neutral': '#ADB5BD'
    }
};

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    initApp();
});

function initApp() {
    // Load saved settings
    loadSettings();
    
    // Initialize components
    initEmotionChart();
    initEventListeners();
    
// Start Camera immediately
    if (AppState.cameraActive) {
        // Toggle false first so the toggle function starts it up correctly
        AppState.cameraActive = false; 
        toggleCamera();
    }
    
    // Load registered users
    loadRegisteredUsers();
    
    showNotification('App initialized successfully!', 'success');
}

function initEventListeners() {
    // Camera toggle
    elements.cameraToggle.addEventListener('click', toggleCamera);
    
    // Registration modal
    elements.registerName.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            captureForRegistration();
        }
    });
    
    // Settings
    elements.settingsAutoRecognition.addEventListener('change', function() {
        AppState.settings.autoRecognition = this.checked;
        if (this.checked) {
            startAutoRecognition();
        } else {
            stopAutoRecognition();
        }
    });
    
    elements.settingsShowSuggestions.addEventListener('change', function() {
        AppState.settings.showSuggestions = this.checked;
    });
    
    // Modal close on outside click
    elements.registrationModal.addEventListener('click', function(e) {
        if (e.target === elements.registrationModal) {
            hideRegistrationModal();
        }
    });
}

// Section Navigation
function showSection(sectionId) {
    // Hide all sections
    document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
    });
    
    // Show selected section
    document.getElementById(`${sectionId}-section`).classList.add('active');
    
    // Update nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
        if (btn.onclick && btn.onclick.toString().includes(sectionId)) {
            btn.classList.add('active');
        }
    });
}

// Camera Controls
async function toggleCamera() {
    AppState.cameraActive = !AppState.cameraActive;
    
    if (AppState.cameraActive) {
        try {
            // Ask browser for camera access
            const stream = await navigator.mediaDevices.getUserMedia({ 
                video: { width: 640, height: 480 } 
            });
            
            // Connect stream to the video element
            elements.videoFeed.srcObject = stream;
            elements.cameraToggle.innerHTML = '<i class="fas fa-pause"></i>';
            showNotification('Camera activated', 'info');
            
            // Start analyzing frames
            startAutoRecognition();
            
        } catch (err) {
            console.error("Camera Error:", err);
            showNotification('Could not access camera. Please allow permissions.', 'error');
            AppState.cameraActive = false;
        }
    } else {
        // Stop the camera
        const stream = elements.videoFeed.srcObject;
        if (stream) {
            const tracks = stream.getTracks();
            tracks.forEach(track => track.stop());
        }
        elements.videoFeed.srcObject = null;
        elements.cameraToggle.innerHTML = '<i class="fas fa-play"></i>';
        showNotification('Camera paused', 'warning');
        stopAutoRecognition();
    }
}

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            showNotification(`Error enabling fullscreen: ${err.message}`, 'error');
        });
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
    }
}

// Face Recognition
function captureForRecognition() {
    captureFrame('recognize');
}

function captureForRegistration() {
    const name = elements.registerName.value.trim();
    if (!name) {
        showNotification('Please enter a name', 'error');
        return;
    }
    
    captureFrame('register', name);
}

function captureFrame(mode, userName = '') {
    showLoading(true);
    
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    
    // Set canvas dimensions to match video
    canvas.width = elements.videoFeed.videoWidth || 640;
    canvas.height = elements.videoFeed.videoHeight || 480;
    
    // Draw current video frame to canvas
    context.drawImage(elements.videoFeed, 0, 0, canvas.width, canvas.height);
    
    // Convert to data URL
    const imageData = canvas.toDataURL('image/jpeg', 0.8);
    
    // Prepare request data
    const requestData = {
        image: imageData,
        mode: mode,
        name: userName
    };
    
    // Send to server
    fetch('/capture_face', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestData)
    })
    .then(response => {
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return response.json();
    })
    .then(data => {
        showLoading(false);
        
        if (data.success) {
            if (mode === 'register') {
                handleRegistrationSuccess(data);
            } else {
                handleRecognitionSuccess(data);
            }
        } else {
            showNotification(data.message, 'error');
        }
    })
    .catch(error => {
        showLoading(false);
        console.error('Error:', error);
        showNotification('Error connecting to server', 'error');
    });
}

function handleRegistrationSuccess(data) {
    showNotification(data.message, 'success');
    hideRegistrationModal();
    loadRegisteredUsers();
}

function handleRecognitionSuccess(data) {
    AppState.currentUser = data.user;
    AppState.currentEmotion = data.emotion;
    
    updateUserDisplay(data.user);
    updateEmotionDisplay(data.emotion);
    
    // Load user history
    loadUserHistory(data.user.name);
    
    showNotification(`Welcome back, ${data.user.name}!`, 'success');
}

function updateUserDisplay(userData) {
    // Update user info section
    elements.noUserInfo.classList.add('hidden');
    elements.userInfo.classList.remove('hidden');
    
    elements.userName.textContent = userData.name;
    elements.userConfidence.textContent = `${(userData.confidence * 100).toFixed(1)}%`;
    elements.lastSeen.textContent = new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
    
    // Update avatar
    const firstLetter = userData.name.charAt(0).toUpperCase();
    elements.userAvatarLarge.textContent = firstLetter;
    elements.userAvatarLarge.style.background = userData.avatar_color || '#667eea';
    
    // Update current user display in navbar
    elements.currentUserDisplay.classList.remove('hidden');
    elements.currentUserName.textContent = userData.name;
    elements.currentUserAvatar.textContent = firstLetter;
    elements.currentUserAvatar.style.background = userData.avatar_color || '#667eea';
}

function updateEmotionDisplay(emotionData) {
    // Update emotion section
    elements.noEmotionDetected.classList.add('hidden');
    elements.emotionDetected.classList.remove('hidden');
    
    const emotionName = emotionData.name;
    const confidence = emotionData.confidence;
    const suggestions = emotionData.suggestions;
    
    // Update emotion icon and title
    elements.emotionIconLarge.textContent = EmotionConfig.icons[emotionName] || '😐';
    elements.emotionTitle.textContent = suggestions.title || emotionName;
    
    // Update confidence bar
    elements.emotionConfidenceBar.style.width = `${confidence * 100}%`;
    elements.emotionConfidenceBar.style.background = EmotionConfig.colors[emotionName] || '#718096';
    elements.emotionConfidenceText.textContent = `${(confidence * 100).toFixed(1)}%`;
    
    // Update suggestions if enabled
    if (AppState.settings.showSuggestions) {
        updateSuggestionsDisplay(suggestions);
    }
    
    // Update chart
    updateEmotionChart(emotionData.all_emotions);
}

function updateSuggestionsDisplay(suggestions) {
    if (!suggestions || !suggestions.suggestions) return;
    
    elements.suggestionsList.classList.remove('hidden');
    elements.suggestionsList.innerHTML = '';
    
    suggestions.suggestions.forEach(suggestion => {
        const suggestionItem = document.createElement('div');
        suggestionItem.className = 'suggestion-item';
        suggestionItem.innerHTML = `
            <i class="fas fa-heart"></i>
            <span>${suggestion}</span>
        `;
        elements.suggestionsList.appendChild(suggestionItem);
    });
}

// Emotion Chart
function initEmotionChart() {
    const ctx = document.getElementById('emotion-chart').getContext('2d');
    
    AppState.emotionChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: Object.keys(EmotionConfig.icons),
            datasets: [{
                label: 'Emotion Probability',
                data: new Array(7).fill(0),
                backgroundColor: Object.values(EmotionConfig.colors),
                borderColor: Object.values(EmotionConfig.colors),
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return `${context.label}: ${(context.raw * 100).toFixed(1)}%`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 1,
                    ticks: {
                        callback: function(value) {
                            return (value * 100) + '%';
                        }
                    }
                },
                x: { grid: { display: false } }
            }
        }
    });
}

function updateEmotionChart(emotions) {
    if (!AppState.emotionChart || !emotions) return;
    
    const labels = Object.keys(EmotionConfig.icons);
    const data = labels.map(label => emotions[label] || 0);
    
    AppState.emotionChart.data.datasets[0].data = data;
    AppState.emotionChart.update();
}

// History Management
function loadUserHistory(userName) {
    showLoading(true);
    
    fetch(`/get_history/${userName}`)
        .then(response => response.json())
        .then(data => {
            showLoading(false);
            updateHistoryDisplay(data.history);
        })
        .catch(error => {
            showLoading(false);
            console.error('Error loading history:', error);
            showNotification('Error loading history', 'error');
        });
}

function updateHistoryDisplay(history) {
    elements.historyContainer.innerHTML = '';
    
    if (!history || history.length === 0) {
        elements.historyContainer.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-chart-line"></i>
                <h3>No History Available</h3>
                <p>Emotion history will appear here once you're recognized</p>
            </div>
        `;
        return;
    }
    
    const historyItems = document.createElement('div');
    historyItems.className = 'history-items';
    
    history.forEach(item => {
        const historyItem = document.createElement('div');
        historyItem.className = 'history-item';
        historyItem.style.background = EmotionConfig.colors[item.emotion] || '#718096';
        
        historyItem.innerHTML = `
            <div class="emotion-emoji">${EmotionConfig.icons[item.emotion] || '😐'}</div>
            <div class="emotion-name">${item.emotion}</div>
            <div class="confidence">${(item.confidence * 100).toFixed(0)}%</div>
            <div class="time">${formatTime(item.time)}</div>
        `;
        
        historyItems.appendChild(historyItem);
    });
    
    elements.historyContainer.appendChild(historyItems);
}

function filterHistory() {
    const timeFilter = elements.timeFilter.value;
    showNotification('Filter applied', 'info');
}

function refreshHistory() {
    if (AppState.currentUser) {
        loadUserHistory(AppState.currentUser.name);
    } else {
        showNotification('Please recognize yourself first', 'warning');
    }
}

function exportHistory() {
    if (!AppState.currentUser) {
        showNotification('Please recognize yourself first', 'error');
        return;
    }
    
    window.open(`/export_history/${AppState.currentUser.name}`, '_blank');
}

// Settings Management
function loadSettings() {
    const savedSettings = localStorage.getItem('emotionAppSettings');
    if (savedSettings) {
        AppState.settings = { ...AppState.settings, ...JSON.parse(savedSettings) };
        
        // Update UI
        elements.settingsAutoRecognition.checked = AppState.settings.autoRecognition;
        elements.settingsShowSuggestions.checked = AppState.settings.showSuggestions;
    }
}

function saveSettings() {
    localStorage.setItem('emotionAppSettings', JSON.stringify(AppState.settings));
    showNotification('Settings saved successfully!', 'success');
}

// User Management
function loadRegisteredUsers() {
    fetch('/get_all_users')
        .then(response => response.json())
        .then(data => {
            updateUsersList(data.users);
        })
        .catch(error => {
            console.error('Error loading users:', error);
        });
}

function updateUsersList(users) {
    const container = document.getElementById('users-list-container');
    
    if (!users || users.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-users"></i>
                <h3>No Users Registered</h3>
                <p>Register users using the "Register New User" button</p>
            </div>
        `;
        return;
    }
    
    const usersList = document.createElement('div');
    usersList.className = 'users-list';
    
    users.forEach(user => {
        const userItem = document.createElement('div');
        userItem.className = 'user-item';
        userItem.style.borderLeft = `4px solid ${user.color}`;
        
        userItem.innerHTML = `
            <div class="user-item-header">
                <div class="user-avatar-small" style="background: ${user.color}">
                    ${user.name.charAt(0).toUpperCase()}
                </div>
                <span class="user-item-name">${user.name}</span>
            </div>
        `;
        
        usersList.appendChild(userItem);
    });
    
    container.innerHTML = '';
    container.appendChild(usersList);
}

// Modal Management
function showRegistrationModal() {
    elements.registrationModal.style.display = 'flex';
    elements.registerName.focus();
}

function hideRegistrationModal() {
    elements.registrationModal.style.display = 'none';
    elements.registerName.value = '';
    elements.registrationStatus.innerHTML = '';
    elements.registrationStatus.className = 'status-message';
}

// Auto Recognition
function startAutoRecognition() {
    if (AppState.autoRecognitionInterval) {
        clearInterval(AppState.autoRecognitionInterval);
    }
    
    AppState.autoRecognitionInterval = setInterval(() => {
        if (!AppState.currentUser && AppState.cameraActive) {
            captureForRecognition();
        }
    }, AppState.recognitionInterval);
}

function stopAutoRecognition() {
    if (AppState.autoRecognitionInterval) {
        clearInterval(AppState.autoRecognitionInterval);
        AppState.autoRecognitionInterval = null;
    }
}

// Utility Functions
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <i class="fas fa-${getNotificationIcon(type)}"></i>
        <span>${message}</span>
    `;
    
    elements.notificationContainer.appendChild(notification);
    
    // Remove notification after 5 seconds
    setTimeout(() => {
        notification.style.animation = 'slideInRight 0.3s ease reverse';
        setTimeout(() => notification.remove(), 300);
    }, 5000);
}

function getNotificationIcon(type) {
    switch(type) {
        case 'success': return 'check-circle';
        case 'error': return 'exclamation-circle';
        case 'warning': return 'exclamation-triangle';
        default: return 'info-circle';
    }
}

function showLoading(show) {
    if (show) {
        elements.loadingOverlay.style.display = 'flex';
    } else {
        elements.loadingOverlay.style.display = 'none';
    }
}

function formatTime(timestamp) {
    if (!timestamp) return '';
    
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
}

// Export functions to global scope for HTML event handlers
window.showSection = showSection;
window.toggleCamera = toggleCamera;
window.toggleFullscreen = toggleFullscreen;
window.captureForRecognition = captureForRecognition;
window.captureForRegistration = captureForRegistration;
window.showRegistrationModal = showRegistrationModal;
window.hideRegistrationModal = hideRegistrationModal;
window.exportHistory = exportHistory;
window.refreshHistory = refreshHistory;
window.filterHistory = filterHistory;
window.saveSettings = saveSettings;