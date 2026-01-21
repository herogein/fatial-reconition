from flask import Flask, render_template, Response, request, jsonify, send_from_directory
from flask_cors import CORS
import cv2
import numpy as np
import tensorflow as tf
from tensorflow.keras.models import load_model
import sqlite3
import json
from datetime import datetime
import base64
from io import BytesIO
from PIL import Image
import face_recognition
import os
import pickle
import traceback

app = Flask(__name__, static_folder='static', template_folder='templates')
app.secret_key = 'emotion-app-secret-key-2024'
CORS(app)

# Load emotion model
try:
    emotion_model = load_model('emotion_model.h5')
    print("✅ Emotion model loaded successfully")
except Exception as e:
    print(f"❌ Error loading emotion model: {e}")
    emotion_model = None

EMOTION_LABELS = ['Angry', 'Disgust', 'Fear', 'Happy', 'Sad', 'Surprise', 'Neutral']

# Emotion suggestions database
EMOTION_SUGGESTIONS = {
    'Angry': {
        'title': '😠 Feeling Angry?',
        'suggestions': [
            "Take 3 deep breaths - inhale for 4, hold for 4, exhale for 6",
            "Step away from the situation for 5 minutes",
            "Write down what's bothering you, then tear it up",
            "Do 10 jumping jacks to release energy",
            "Listen to calming instrumental music"
        ],
        'color': '#FF6B6B'
    },
    'Disgust': {
        'title': '🤢 Feeling Disgusted?',
        'suggestions': [
            "Focus on something beautiful around you",
            "Practice mindfulness - observe without judgment",
            "Change your environment temporarily",
            "Recall something that makes you laugh",
            "Clean or organize a small space"
        ],
        'color': '#51CF66'
    },
    'Fear': {
        'title': '😨 Feeling Fearful?',
        'suggestions': [
            "Ask yourself: What's the worst that can happen?",
            "Practice grounding: Name 5 things you can see, 4 you can touch...",
            "Visualize the situation going well",
            "Talk to someone you trust about your fear",
            "Write down evidence against your fear"
        ],
        'color': '#339AF0'
    },
    'Happy': {
        'title': '😊 Feeling Happy!',
        'suggestions': [
            "Share your happiness with someone else",
            "Savor this moment - take a mental picture",
            "Do something kind for someone",
            "Dance to your favorite song",
            "Write down what made you happy today"
        ],
        'color': '#FFD43B'
    },
    'Sad': {
        'title': '😢 Feeling Sad',
        'suggestions': [
            "It's okay to feel sad - acknowledge your emotions",
            "Call or text a friend or family member",
            "Watch your favorite comfort movie",
            "Take a warm shower or bath",
            "Write a letter to yourself"
        ],
        'color': '#748FFC'
    },
    'Surprise': {
        'title': '😲 Surprised!',
        'suggestions': [
            "Take a moment to process what happened",
            "Share the surprise with someone",
            "Consider if this opens new opportunities",
            "Take a few deep breaths to center yourself",
            "Write about the experience in a journal"
        ],
        'color': '#CC5DE8'
    },
    'Neutral': {
        'title': '😐 Feeling Neutral',
        'suggestions': [
            "Check in with your body - how do you really feel?",
            "Try a quick mindfulness exercise",
            "Do something creative or playful",
            "Plan something to look forward to",
            "Take a short walk outside"
        ],
        'color': '#ADB5BD'
    }
}

class EmotionFaceSystem:
    def __init__(self):
        self.setup_database()
        self.load_known_faces()
        
    def setup_database(self):
        """Initialize database"""
        self.conn = sqlite3.connect('users.db', check_same_thread=False)
        self.cursor = self.conn.cursor()
        
        # Users table
        self.cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                face_encoding BLOB,
                avatar_color TEXT,
                registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        
        # Emotions history
        self.cursor.execute('''
            CREATE TABLE IF NOT EXISTS emotions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                emotion TEXT,
                confidence REAL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        ''')
        
        self.conn.commit()
        print("✅ Database initialized")
        
    def load_known_faces(self):
        """Load known faces from database"""
        self.known_faces = {}
        self.users_info = {}
        
        try:
            self.cursor.execute("SELECT id, name, face_encoding, avatar_color FROM users")
            rows = self.cursor.fetchall()
            
            for user_id, name, encoding_blob, avatar_color in rows:
                if encoding_blob:
                    try:
                        encoding = pickle.loads(encoding_blob)
                        self.known_faces[name] = encoding
                        self.users_info[name] = {
                            'id': user_id,
                            'avatar_color': avatar_color or self.generate_avatar_color(name)
                        }
                    except Exception as e:
                        print(f"Warning: Could not load face encoding for {name}: {e}")
        except Exception as e:
            print(f"Error loading known faces: {e}")
                    
    def generate_avatar_color(self, name):
        """Generate consistent color for user avatar"""
        colors = [
            '#FF6B6B', '#4ECDC4', '#FFD166', '#06D6A0', 
            '#118AB2', '#073B4C', '#EF476F', '#7209B7'
        ]
        return colors[hash(name) % len(colors)]
    
    def register_user(self, name, face_image):
        """Register new user with face"""
        try:
            # Generate face encoding
            rgb_image = cv2.cvtColor(face_image, cv2.COLOR_BGR2RGB)
            
            # Detect face
            face_locations = face_recognition.face_locations(rgb_image)
            if not face_locations:
                return False, "No face detected. Please ensure your face is clearly visible."
            
            # Get face encoding
            face_encodings = face_recognition.face_encodings(rgb_image, face_locations)
            if not face_encodings:
                return False, "Could not extract face features. Try again with better lighting."
            
            # Generate avatar color
            avatar_color = self.generate_avatar_color(name)
            
            # Save to database
            encoding_blob = pickle.dumps(face_encodings[0])
            
            try:
                self.cursor.execute(
                    """INSERT INTO users (name, face_encoding, avatar_color) 
                       VALUES (?, ?, ?)""",
                    (name, encoding_blob, avatar_color)
                )
                self.conn.commit()
                
                # Update in-memory cache
                self.known_faces[name] = face_encodings[0]
                self.users_info[name] = {
                    'id': self.cursor.lastrowid,
                    'avatar_color': avatar_color
                }
                
                return True, f"User '{name}' registered successfully!"
                
            except sqlite3.IntegrityError:
                return False, f"User '{name}' already exists"
            except Exception as e:
                return False, f"Database error: {str(e)}"
                
        except Exception as e:
            return False, f"Registration error: {str(e)}"
    
    def recognize_user(self, face_image):
        """Recognize user from face"""
        try:
            rgb_image = cv2.cvtColor(face_image, cv2.COLOR_BGR2RGB)
            
            # Detect face
            face_locations = face_recognition.face_locations(rgb_image)
            if not face_locations:
                return None, 0, "No face detected"
            
            # Get encoding
            face_encodings = face_recognition.face_encodings(rgb_image, face_locations)
            if not face_encodings:
                return None, 0, "Could not extract face features"
            
            current_encoding = face_encodings[0]
            
            # Compare with known faces
            best_match = None
            best_distance = 1.0
            
            for name, known_encoding in self.known_faces.items():
                distance = face_recognition.face_distance([known_encoding], current_encoding)[0]
                
                # Lower distance = better match
                if distance < best_distance and distance < 0.6:  # Threshold
                    best_distance = distance
                    best_match = name
            
            if best_match:
                confidence = 1 - best_distance
                return best_match, confidence, None
            else:
                return None, 0, "User not recognized"
                
        except Exception as e:
            return None, 0, f"Recognition error: {str(e)}"
    
    def recognize_emotion(self, face_image):
        """Recognize emotion from face"""
        try:
            if emotion_model is None:
                return "Neutral", 0.5, {}
            
            # Convert to grayscale and resize
            gray = cv2.cvtColor(face_image, cv2.COLOR_BGR2GRAY)
            resized = cv2.resize(gray, (48, 48))
            normalized = resized / 255.0
            reshaped = normalized.reshape(1, 48, 48, 1)
            
            # Predict
            predictions = emotion_model.predict(reshaped, verbose=0)
            emotion_idx = np.argmax(predictions[0])
            confidence = float(np.max(predictions[0]))
            emotion = EMOTION_LABELS[emotion_idx]
            
            # Get all probabilities
            all_emotions = {
                EMOTION_LABELS[i]: float(predictions[0][i])
                for i in range(len(EMOTION_LABELS))
            }
            
            return emotion, confidence, all_emotions
            
        except Exception as e:
            print(f"Emotion recognition error: {e}")
            return "Neutral", 0.5, {}
    
    def log_emotion(self, user_name, emotion, confidence):
        """Log emotion for user"""
        try:
            if user_name in self.users_info:
                user_id = self.users_info[user_name]['id']
                self.cursor.execute(
                    """INSERT INTO emotions (user_id, emotion, confidence) 
                       VALUES (?, ?, ?)""",
                    (user_id, emotion, confidence)
                )
                self.conn.commit()
                return True
            return False
        except Exception as e:
            print(f"Error logging emotion: {e}")
            return False
    
    def get_user_history(self, user_name, limit=10):
        """Get emotion history for user"""
        try:
            if user_name in self.users_info:
                user_id = self.users_info[user_name]['id']
                self.cursor.execute(
                    """SELECT emotion, confidence, created_at 
                       FROM emotions 
                       WHERE user_id = ? 
                       ORDER BY created_at DESC 
                       LIMIT ?""",
                    (user_id, limit)
                )
                return self.cursor.fetchall()
            return []
        except Exception as e:
            print(f"Error getting history: {e}")
            return []
    
    def get_all_users(self):
        """Get list of all registered users"""
        try:
            self.cursor.execute("SELECT name, avatar_color FROM users ORDER BY name")
            return self.cursor.fetchall()
        except Exception as e:
            print(f"Error getting users: {e}")
            return []

# Initialize system
face_system = EmotionFaceSystem()

# Global variable for video capture
camera = None

def get_camera():
    """Get camera instance"""
    global camera
    if camera is None:
        camera = cv2.VideoCapture(0)
        camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    return camera

@app.route('/')
def index():
    """Render main page"""
    return render_template('index.html')

@app.route('/video_feed')
def video_feed():
    """Video streaming route"""
    def generate_frames():
        camera = get_camera()
        while True:
            success, frame = camera.read()
            if not success:
                break
            
            # Resize for faster processing
            frame = cv2.resize(frame, (640, 480))
            
            # Detect faces
            try:
                rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                face_locations = face_recognition.face_locations(rgb_frame)
                
                for (top, right, bottom, left) in face_locations:
                    # Draw rectangle
                    cv2.rectangle(frame, (left, top), (right, bottom), (0, 255, 0), 2)
                    
                    # Extract face for emotion recognition
                    face_image = frame[top:bottom, left:right]
                    if face_image.size > 0:
                        emotion, confidence, _ = face_system.recognize_emotion(face_image)
                        
                        # Display emotion
                        label = f"{emotion} ({confidence:.0%})"
                        cv2.putText(frame, label, (left, top-10), 
                                   cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)
            except Exception as e:
                print(f"Face detection error: {e}")
            
            # Encode frame
            ret, buffer = cv2.imencode('.jpg', frame, 
                                       [int(cv2.IMWRITE_JPEG_QUALITY), 85])
            frame = buffer.tobytes()
            
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame + b'\r\n')
    
    return Response(generate_frames(),
                   mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/capture_face', methods=['POST'])
def capture_face():
    """Capture face for registration or recognition"""
    try:
        data = request.json
        if not data or 'image' not in data:
            return jsonify({'success': False, 'message': 'No image data provided'})
        
        image_data = data['image'].split(',')[1]
        
        # Decode image
        image_bytes = base64.b64decode(image_data)
        image = Image.open(BytesIO(image_bytes))
        frame = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
        
        # Process based on mode
        mode = data.get('mode', 'recognize')
        
        if mode == 'register':
            name = data.get('name', '').strip()
            if not name:
                return jsonify({'success': False, 'message': 'Please enter a name'})
            
            success, message = face_system.register_user(name, frame)
            return jsonify({'success': success, 'message': message})
        
        else:  # recognize
            user_name, confidence, error = face_system.recognize_user(frame)
            
            if user_name:
                # Get user info
                user_info = face_system.users_info.get(user_name, {})
                
                # Log current emotion
                emotion, emotion_conf, all_emotions = face_system.recognize_emotion(frame)
                face_system.log_emotion(user_name, emotion, emotion_conf)
                
                # Get suggestions
                suggestions = EMOTION_SUGGESTIONS.get(emotion, EMOTION_SUGGESTIONS['Neutral'])
                
                return jsonify({
                    'success': True,
                    'user': {
                        'name': user_name,
                        'avatar_color': user_info.get('avatar_color', '#808080'),
                        'confidence': float(confidence)
                    },
                    'emotion': {
                        'name': emotion,
                        'confidence': float(emotion_conf),
                        'all_emotions': all_emotions,
                        'suggestions': suggestions
                    }
                })
            else:
                return jsonify({
                    'success': False,
                    'message': error or 'User not recognized'
                })
                
    except Exception as e:
        print(f"Capture face error: {traceback.format_exc()}")
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'})

@app.route('/get_history/<user_name>')
def get_history(user_name):
    """Get emotion history for user"""
    try:
        history = face_system.get_user_history(user_name, limit=20)
        
        formatted_history = []
        for emotion, confidence, timestamp in history:
            formatted_history.append({
                'emotion': emotion,
                'confidence': confidence,
                'time': timestamp,
                'date': timestamp.split()[0] if timestamp else ''
            })
        
        return jsonify({'history': formatted_history})
    except Exception as e:
        return jsonify({'error': str(e)})

@app.route('/get_all_users')
def get_all_users():
    """Get all registered users"""
    try:
        users = face_system.get_all_users()
        return jsonify({'users': [{'name': name, 'color': color} for name, color in users]})
    except Exception as e:
        return jsonify({'error': str(e)})

@app.route('/get_suggestions/<emotion>')
def get_suggestions(emotion):
    """Get suggestions for specific emotion"""
    emotion_data = EMOTION_SUGGESTIONS.get(emotion, EMOTION_SUGGESTIONS['Neutral'])
    return jsonify(emotion_data)

@app.route('/export_history/<user_name>')
def export_history(user_name):
    """Export user history as CSV"""
    try:
        if user_name in face_system.users_info:
            user_id = face_system.users_info[user_name]['id']
            
            face_system.cursor.execute(
                """SELECT created_at, emotion, confidence 
                   FROM emotions 
                   WHERE user_id = ? 
                   ORDER BY created_at""",
                (user_id,)
            )
            history = face_system.cursor.fetchall()
            
            # Create CSV
            csv_data = "Date,Time,Emotion,Confidence\n"
            for timestamp, emotion, confidence in history:
                if timestamp and ' ' in str(timestamp):
                    date, time = str(timestamp).split(' ', 1)
                    csv_data += f'{date},{time},{emotion},{confidence:.2f}\n'
            
            return Response(
                csv_data,
                mimetype="text/csv",
                headers={"Content-disposition": 
                        f"attachment; filename={user_name}_emotion_history.csv"}
            )
        
        return jsonify({'error': 'User not found'})
    except Exception as e:
        return jsonify({'error': str(e)})

@app.route('/static/<path:path>')
def serve_static(path):
    """Serve static files"""
    return send_from_directory('static', path)

@app.route('/health')
def health_check():
    """Health check endpoint"""
    return jsonify({'status': 'healthy', 'model_loaded': emotion_model is not None})

if __name__ == '__main__':
    # Create directories if they don't exist
    os.makedirs('templates', exist_ok=True)
    os.makedirs('static/css', exist_ok=True)
    os.makedirs('static/js', exist_ok=True)
    os.makedirs('static/images', exist_ok=True)
    
    print("=" * 50)
    print("🎭 Emotion Recognition Web App")
    print("=" * 50)
    print("Starting server...")
    print(f"Model loaded: {'✅' if emotion_model else '❌'}")
    print("Access the app at: http://localhost:5000")
    print("Press Ctrl+C to stop")
    print("=" * 50)
    
    app.run(host='0.0.0.0', port=5000, debug=True, threaded=True)