const mongoose = require('mongoose');
require('dotenv').config();

async function check() {
  await mongoose.connect(process.env.MONGO_URI);
  const User = require('./src/models/User');
  const Skill = require('./src/models/Skill');
  const StudentProfile = require('./src/models/StudentProfile');
  
  const user = await User.findOne();
  console.log("User:", user.email);
  const profile = await StudentProfile.findOne({ user: user._id });
  console.log("Profile:", profile);
  const skills = await Skill.find({ user: user._id });
  console.log("Skills:", skills);
  
  mongoose.disconnect();
}
check();
