const mongoose = require('mongoose');

const policyRuleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    // Required, but null is a valid value (maxDreamOffers defaults to null), so the
    // built-in required validator (which rejects null) is replaced by the hook below.
    value: { type: mongoose.Schema.Types.Mixed },
    scope: { type: String, required: true, trim: true, default: 'global' },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

policyRuleSchema.pre('validate', function requireValue() {
  if (this.value === undefined) {
    this.invalidate('value', 'Path `value` is required.', undefined, 'required');
  }
});

policyRuleSchema.index({ key: 1 }, { unique: true });

module.exports = mongoose.model('PolicyRule', policyRuleSchema);
