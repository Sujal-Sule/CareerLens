const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Project = require('../models/Project');
const Opportunity = require('../models/Opportunity');
const SourceDocument = require('../models/SourceDocument');
const MatchResult = require('../models/MatchResult');
const ReadinessResult = require('../models/ReadinessResult');
const ReadinessSnapshot = require('../models/ReadinessSnapshot');
const Application = require('../models/Application');
const ProcessingRun = require('../models/ProcessingRun');
const Notification = require('../models/Notification');
const ConnectorAccount = require('../models/ConnectorAccount');
const GitHubRepository = require('../models/GitHubRepository');
const EmailIngestionRecord = require('../models/EmailIngestionRecord');
const AssessmentSession = require('../models/AssessmentSession');
const InterviewSession = require('../models/InterviewSession');
const auth = require('../middleware/auth');
const { connection, processingQueue } = require('../config/redis');
const {
  verifyOtpHash,
  issueAndSendEmailOtp,
  OTP_RESEND_COOLDOWN_MS
} = require('../services/emailOtpService');
const router = express.Router();

const getGoogleAuthConfig = () => {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const backendUrl = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    callbackUrl: process.env.GOOGLE_AUTH_CALLBACK_URL || `${backendUrl}/api/auth/google/callback`,
    frontendUrl
  };
};

const queueWelcomeSafely = async (user) => {
  if (connection.status !== 'ready') return;
  try {
    await processingQueue.add('welcome-processing', {
      userId: user._id,
      email: user.email
    });
  } catch {}
};

const serializeUser = (user) => ({
  id: user._id,
  email: user.email,
  name: user.name,
  phone: user.phone || '',
  avatarUrl: user.avatarUrl || '',
  location: user.location || '',
  bio: user.bio || '',
  authProvider: user.authProvider || 'local',
  emailVerified: Boolean(user.emailVerified),
  createdAt: user.createdAt,
  updatedAt: user.updatedAt
});

router.post('/register', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim();

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and password (min 6 characters) are required.' });
    }

    let user = await User.findOne({ email });
    if (user && user.emailVerified) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    if (user) {
      user.name = name;
      user.password = password;
      user.emailVerified = false;
    } else {
      user = new User({ email, password, name, emailVerified: false });
    }

    const otpMeta = await issueAndSendEmailOtp(user);

    res.status(201).json({
      success: true,
      requiresOtp: true,
      email: user.email,
      message: 'Verification code sent to your email.',
      ...otpMeta
    });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid login credentials' });
    }
    if (!user.password && user.authProvider === 'google') {
      return res.status(401).json({ error: 'This account uses Google Sign-In. Please click Continue with Google.' });
    }
    if (!(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid login credentials' });
    }

    if (!user.emailVerified) {
      const otpMeta = await issueAndSendEmailOtp(user);
      return res.status(403).json({
        requiresOtp: true,
        email: user.email,
        error: 'Email verification required. Enter the 6-digit code sent to your email.',
        ...otpMeta
      });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '7d' });
    res.json({ user: serializeUser(user), token });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.post('/verify-otp', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();

    if (!email || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Enter a valid email and 6-digit verification code.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (!user.emailOtpHash || !user.emailOtpExpiresAt || user.emailOtpExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
    }

    if (user.emailOtpAttempts >= 5) {
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
    }

    if (!verifyOtpHash(email, otp, user.emailOtpHash)) {
      user.emailOtpAttempts += 1;
      await user.save();
      return res.status(400).json({ error: 'Invalid verification code. Please check your email and try again.' });
    }

    user.emailVerified = true;
    user.emailOtpHash = '';
    user.emailOtpExpiresAt = undefined;
    user.emailOtpAttempts = 0;
    await user.save();

    await StudentProfile.findOneAndUpdate(
      { user: user._id },
      { $setOnInsert: { user: user._id } },
      { upsert: true }
    );
    await queueWelcomeSafely(user);

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '7d' });
    res.json({ success: true, user: serializeUser(user), token });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Verification failed' });
  }
});

router.post('/resend-otp', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (user.lastOtpSentAt && Date.now() - user.lastOtpSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - user.lastOtpSentAt.getTime())) / 1000);
      return res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
    }

    const otpMeta = await issueAndSendEmailOtp(user);
    res.json({
      success: true,
      email: user.email,
      message: 'A new 6-digit verification code has been sent.',
      ...otpMeta
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to resend code' });
  }
});

router.get('/google/status', (req, res) => {
  const cfg = getGoogleAuthConfig();
  res.json({
    configured: Boolean(cfg.clientId && cfg.clientSecret),
    callbackUrl: cfg.callbackUrl
  });
});

router.get('/google', (req, res) => {
  const cfg = getGoogleAuthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    const msg = encodeURIComponent('Google OAuth is not configured on this server.');
    return res.redirect(`${cfg.frontendUrl}/login?googleError=${msg}`);
  }

  const state = jwt.sign(
    { purpose: 'google_login_oauth', nonce: crypto.randomBytes(8).toString('hex') },
    process.env.JWT_SECRET || 'fallback_secret',
    { expiresIn: '10m' }
  );

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.callbackUrl,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', async (req, res) => {
  const cfg = getGoogleAuthConfig();
  try {
    const { code, state, error, error_description: errorDescription } = req.query;
    if (error) {
      const msg = encodeURIComponent(errorDescription || error || 'Google sign-in was cancelled.');
      return res.redirect(`${cfg.frontendUrl}/login?googleError=${msg}`);
    }
    if (!code || !state) {
      return res.redirect(`${cfg.frontendUrl}/login?googleError=${encodeURIComponent('Missing Google authorization parameters.')}`);
    }

    const decodedState = jwt.verify(String(state), process.env.JWT_SECRET || 'fallback_secret');
    if (decodedState.purpose !== 'google_login_oauth') {
      throw new Error('Invalid Google authentication state.');
    }

    const tokenRes = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        code: String(code),
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.callbackUrl,
        grant_type: 'authorization_code'
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const userInfoRes = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenRes.data.access_token}` }
    });

    const profile = userInfoRes.data || {};
    const email = String(profile.email || '').trim().toLowerCase();
    if (!email || profile.verified_email === false) {
      throw new Error('A verified Google email address is required.');
    }

    let user = await User.findOne({
      $or: [{ googleId: String(profile.id) }, { email }]
    });

    if (!user) {
      user = new User({
        email,
        name: String(profile.name || email.split('@')[0]).trim(),
        googleId: String(profile.id || ''),
        avatarUrl: String(profile.picture || '').trim(),
        authProvider: 'google',
        emailVerified: true
      });
      await user.save();
      await StudentProfile.findOneAndUpdate(
        { user: user._id },
        { $setOnInsert: { user: user._id } },
        { upsert: true }
      );
      await queueWelcomeSafely(user);
    } else {
      let dirty = false;
      if (!user.emailVerified) {
        user.emailVerified = true;
        dirty = true;
      }
      if (!user.googleId && profile.id) {
        user.googleId = String(profile.id);
        dirty = true;
      }
      if (!user.avatarUrl && profile.picture) {
        user.avatarUrl = String(profile.picture).trim();
        dirty = true;
      }
      if (dirty) await user.save();
    }

    const handoffCode = jwt.sign(
      { userId: user._id, purpose: 'google_login_handoff' },
      process.env.JWT_SECRET || 'fallback_secret',
      { expiresIn: '2m' }
    );

    res.redirect(`${cfg.frontendUrl}/login?googleCode=${encodeURIComponent(handoffCode)}`);
  } catch (err) {
    const detail = err.response?.data?.error_description || err.response?.data?.error || err.message || 'Google authentication failed.';
    res.redirect(`${cfg.frontendUrl}/login?googleError=${encodeURIComponent(detail)}`);
  }
});

router.post('/google/exchange', async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Missing Google handoff code' });
    }
    const decoded = jwt.verify(String(code), process.env.JWT_SECRET || 'fallback_secret');
    if (decoded.purpose !== 'google_login_handoff' || !decoded.userId) {
      return res.status(401).json({ error: 'Invalid or expired Google handoff code' });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(404).json({ error: 'User account not found' });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '7d' });
    res.json({ success: true, user: serializeUser(user), token });
  } catch {
    res.status(401).json({ error: 'Google login session expired. Please try again.' });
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

router.delete('/me', auth, async (req, res) => {
  try {
    const userId = req.user._id;
    const docs = await SourceDocument.find({ user: userId }).select('fileUrl').lean();
    const uploadsRoot = path.resolve(__dirname, '../../uploads');
    for (const doc of docs) {
      if (doc.fileUrl) {
        const resolvedPath = path.resolve(doc.fileUrl);
        if (resolvedPath.startsWith(uploadsRoot) && fs.existsSync(resolvedPath)) {
          try {
            fs.unlinkSync(resolvedPath);
          } catch {}
        }
      }
    }

    await Promise.all([
      StudentProfile.deleteMany({ user: userId }),
      Skill.deleteMany({ user: userId }),
      Evidence.deleteMany({ user: userId }),
      Project.deleteMany({ user: userId }),
      Opportunity.deleteMany({ user: userId }),
      SourceDocument.deleteMany({ user: userId }),
      MatchResult.deleteMany({ user: userId }),
      ReadinessResult.deleteMany({ user: userId }),
      ReadinessSnapshot.deleteMany({ user: userId }),
      Application.deleteMany({ user: userId }),
      ProcessingRun.deleteMany({ user: userId }),
      Notification.deleteMany({ user: userId }),
      ConnectorAccount.deleteMany({ user: userId }),
      GitHubRepository.deleteMany({ user: userId }),
      EmailIngestionRecord.deleteMany({ user: userId }),
      AssessmentSession.deleteMany({ user: userId }),
      InterviewSession.deleteMany({ user: userId })
    ]);

    const deletedUser = await User.findByIdAndDelete(userId);
    if (!deletedUser) {
      return res.status(404).json({ error: 'User account not found' });
    }

    res.json({ success: true, message: 'Account and all associated data deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to delete account' });
  }
});

module.exports = router;
