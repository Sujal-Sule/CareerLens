const express = require('express');
const router = express.Router();
const axios = require('axios');
const auth = require('../middleware/auth');
const { mlUrl, mlHeaders } = require('../config/ml');

router.get('/catalog', auth, async (req, res, next) => {
  try {
    const response = await axios.get(mlUrl('/skills/catalog'), {
      headers: mlHeaders(req.user?._id)
    });
    res.json({ success: true, catalog: response.data });
  } catch (err) {
    next(err);
  }
});

router.post('/normalize', auth, async (req, res, next) => {
  try {
    const { skills } = req.body;
    const response = await axios.post(
      mlUrl('/skills/normalize'),
      { skills: Array.isArray(skills) ? skills : [] },
      { headers: mlHeaders(req.user?._id) }
    );
    res.json({ success: true, ...response.data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

