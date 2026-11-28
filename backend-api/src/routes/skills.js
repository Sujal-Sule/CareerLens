const express = require('express');
const router = express.Router();
const axios = require('axios');
const auth = require('../middleware/auth');

router.get('/catalog', auth, async (req, res, next) => {
  try {
    const response = await axios.get('http://localhost:8000/skills/catalog');
    res.json({ success: true, catalog: response.data });
  } catch (err) {
    next(err);
  }
});

router.post('/normalize', auth, async (req, res, next) => {
  try {
    const { skills } = req.body;
    const response = await axios.post('http://localhost:8000/skills/normalize', {
      skills: Array.isArray(skills) ? skills : []
    });
    res.json({ success: true, ...response.data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

