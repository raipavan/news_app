const express = require('express');
const ctrl = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (req, res) => {
  res.status(403).json({
    message: 'Public registration is disabled. Contact an administrator.',
    code: 'REGISTRATION_DISABLED',
  });
});
router.post('/login', ctrl.login);
router.post('/refresh', ctrl.refresh);
router.post('/logout', ctrl.logout);
router.post('/forgot-password', ctrl.forgotPassword);
router.post('/reset-password', ctrl.resetPassword);
router.get('/dev-accounts', ctrl.devAccounts);
router.post('/dev-login', ctrl.devLogin);
router.get('/me', authenticate, ctrl.me);

module.exports = router;
