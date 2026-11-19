process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_EXPIRES_IN = '1d';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/unused-in-tests';
process.env.POLICY_CACHE_TTL_SECONDS = '300';
process.env.MAIL_FROM = 'PCMS <no-reply@pcms.test>';
