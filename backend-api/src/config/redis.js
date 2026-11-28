const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');

// backend-api/src/config/redis.js
const connection = process.env.REDIS_URL 
  ? new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null })
  : new IORedis({
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || 6379,
      maxRetriesPerRequest: null
    });


connection.on('error', (err) => {
  console.error('Redis connection error:', err);
});

connection.on('ready', () => {
  console.log('Redis connected successfully');
});

// Example Queue
const processingQueue = new Queue('processing-queue', { connection });

module.exports = {
  connection,
  processingQueue,
  Worker
};
