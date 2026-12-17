const Notification = require('../models/Notification');

const TAB_KEYS = ['all', 'unread', 'match', 'processing', 'readiness'];

const TAB_PREDICATES = {
  all: {},
  unread: { read: false },
  match: { $or: [{ category: 'MATCH' }, { type: 'MATCH_FOUND' }] },
  processing: { category: 'PROCESSING' },
  readiness: { $or: [{ category: 'READINESS' }, { type: 'READINESS_UPDATE' }] }
};

function buildNotificationFilter(userId, { tab, category, unreadOnly } = {}) {
  const filter = { user: userId };
  const isUnreadOnly = unreadOnly === true || unreadOnly === 'true';
  let normalizedTab = String(tab || category || 'all').trim().toLowerCase();

  if (normalizedTab === 'all' && isUnreadOnly) {
    normalizedTab = 'unread';
  }

  if (Object.prototype.hasOwnProperty.call(TAB_PREDICATES, normalizedTab)) {
    Object.assign(filter, TAB_PREDICATES[normalizedTab]);
  } else if (normalizedTab) {
    filter.category = normalizedTab.toUpperCase();
  }

  if (isUnreadOnly && normalizedTab !== 'unread') {
    filter.read = false;
  }

  return filter;
}

async function getNotificationCounts(userId) {
  const values = await Promise.all(
    TAB_KEYS.map((tab) => Notification.countDocuments(buildNotificationFilter(userId, { tab })))
  );

  return TAB_KEYS.reduce((acc, tab, index) => {
    acc[tab] = values[index] || 0;
    return acc;
  }, {});
}

module.exports = {
  TAB_KEYS,
  buildNotificationFilter,
  getNotificationCounts
};
