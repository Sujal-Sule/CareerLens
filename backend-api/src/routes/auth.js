const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { processingQueue } = require('../config/redis');
const router = express.Router();

const serializeUser = (user) => ({
  id: user._id,
  email: user.email,
  name: user.name,
  phone: user.phone || '',
  avatarUrl: user.avatarUrl || '',
  location: user.location || '',
  bio: user.bio || '',
  authProvider: user.authProvider || 'local',
  createdAt: user.createdAt,
  updatedAt: user.updatedAt
});

router.post('/register', async (req, res, next) => {
  try {
    const { email, password, name } = req.body;
    
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400);
      throw new Error('Email already exists');
    }

    const user = new User({ email, password, name });
    await user.save();

    await processingQueue.add('welcome-processing', { 
      userId: user._id, 
      email: user.email 
    });

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '7d' });
    res.status(201).json({ success: true, user: serializeUser(user), token });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    const user = await User.findOne({ email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid login credentials' });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '7d' });
    res.json({ user: serializeUser(user), token });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.get('/me', auth, async (req, res) => {
  res.json({ user: serializeUser(req.user) });
});

router.patch('/me', auth, async (req, res) => {
  try {
    const { name, phone, avatarUrl, location, bio } = req.body || {};
    const updates = {};
    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (!trimmedName) {
        return res.status(400).json({ error: 'Full name cannot be empty' });
      }
      updates.name = trimmedName;
    }
    if (phone !== undefined) updates.phone = String(phone).trim();
    if (avatarUrl !== undefined) updates.avatarUrl = String(avatarUrl).trim();
    if (location !== undefined) updates.location = String(location).trim();
    if (bio !== undefined) updates.bio = String(bio).trim();

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!updatedUser) {
      return res.status(404).json({ error: 'User account not found' });
    }
    res.json({ user: serializeUser(updatedUser) });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to update account' });
  }
});

module.exports = router;
