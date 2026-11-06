// Used only by the seed script. Never import this file anywhere else except policyService.seedDefaultPolicy. Rules read values through policyService.

const POLICY_DEFAULTS = Object.freeze(
  [
    { key: 'onePerOffer', value: true },
    { key: 'blockTrigger', value: 'selection' },
    { key: 'dreamMode', value: 'cpcFlag' },
    { key: 'maxDreamOffers', value: null },
    { key: 'rejectedOfferStillPlaced', value: true },
    { key: 'companyCancelUnblocks', value: true },
    { key: 'internshipBlocksFullTime', value: true },
    { key: 'dreamAllowedDuringInternship', value: true },
    { key: 'offerChoiceDeadlineDays', value: 3 },
    { key: 'multiOfferFallback', value: 'earliestJoiningDate' },
    { key: 'debarDrivesDefault', value: 3 },
    { key: 'autoProposeDebarment', value: true },
    { key: 'registrationWindowDays', value: 2 },
    { key: 'criteriaLockAfterPublish', value: true },
    { key: 'registrationReopen', value: 'never' },
    { key: 'maxActiveBacklogsDefault', value: 0 },
  ].map((entry) => Object.freeze(entry))
);

module.exports = POLICY_DEFAULTS;
