    const express = require('express');
    const mongoose = require('mongoose');
    const dotenv = require('dotenv');
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const User = require('./models/user');
    const Plan = require('./models/plan');

    // Load environment variables from .env file
    dotenv.config();

    const app = express();
    const PORT = process.env.PORT || 5000;

    // Middleware
    app.use(express.json());

    // Database Connection
    mongoose.connect(process.env.MONGO_URI, {
        useNewUrlParser: true,
        useUnifiedTopology: true
    });

    mongoose.connection.on('connected', () => {
        console.log('MongoDB connected successfully');
    });

    mongoose.connection.on('error', (err) => {
        console.error('MongoDB connection error:', err);
    });

    // Initialize Google Gemini API
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

    // --- API ROUTES ---

    // Route for user registration
    app.post('/api/register', async (req, res) => {
        try {
            const { username, email, password } = req.body;
            
            // Check if user already exists
            const existingUser = await User.findOne({ email });
            if (existingUser) {
                return res.status(400).json({ message: 'User already exists' });
            }
            
            // Create a new user
            const newUser = new User({ username, email, password });
            await newUser.save();
            
            res.status(201).json({ message: 'User created successfully', user: newUser });
        } catch (err) {
            // Handle Mongoose validation errors
            if (err.name === 'ValidationError') {
                const messages = Object.values(err.errors).map(val => val.message);
                return res.status(400).json({ message: messages.join(', ') });
            }
            res.status(500).json({ message: 'Server error', error: err.message });
        }
    });

    // Route to generate AI-powered fitness and nutrition plan
    app.post('/api/generate-plan', async (req, res) => {
        try {
            const { userId, userProfile, goal, dietary } = req.body;

            const prompt = `
                You are an expert fitness and nutrition planner.
                Generate a 7-day personalized workout and meal plan based on the following user data:
                - User ID: ${userId}
                - Goal: ${goal}
                - Dietary Preferences: ${dietary}
                - User Profile: ${JSON.stringify(userProfile)}
                
                The response should be a single JSON object, following this exact structure. Do not include any additional text or formatting outside of the JSON object.
                
                {
                "workoutPlan": [
                    { "day": "Monday", "exercises": [{ "name": "Pushups", "sets": "3", "reps": "10" }] }
                ],
                "mealPlan": [
                    { "day": "Monday", "meals": [{ "name": "Breakfast", "food": "Oatmeal", "calories": "300" }] }
                ]
                }
            `;
            
            const result = await model.generateContent(prompt);
            const response = await result.response;
            let text = await response.text();

            // Clean up the response by removing markdown code fences
            const jsonStartIndex = text.indexOf('{');
            const jsonEndIndex = text.lastIndexOf('}');
            if (jsonStartIndex !== -1 && jsonEndIndex !== -1 && jsonEndIndex > jsonStartIndex) {
                text = text.substring(jsonStartIndex, jsonEndIndex + 1);
            }
            text = text.trim(); // Trim any leading/trailing whitespace

            const aiPlan = JSON.parse(text);

            const newPlan = new Plan({
                userId,
                planType: 'combined', 
                content: aiPlan
            });
            await newPlan.save();
            
            res.status(201).json({ message: 'Plan generated and saved successfully', plan: newPlan });
            
        } catch (err) {
            console.error("Error generating plan:", err);
            res.status(500).json({ message: 'Error generating plan', error: err.message });
        }
    });

    // Start the server
    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
//added this comment