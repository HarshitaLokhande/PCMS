const { pickFinalOffer, median, round2, percent, countFunnel } = require('../src/utils/analyticsMath');

describe('pickFinalOffer (D231)', () => {
  it('returns the offer with isFinal true', () => {
    const offers = [
      { type: 'fulltime', status: 'Selected', isFinal: false, packageLpa: 10 },
      { type: 'fulltime', status: 'Accepted', isFinal: true, packageLpa: 20 },
    ];
    expect(pickFinalOffer(offers).packageLpa).toBe(20);
  });

  it('returns the only active offer when none is final', () => {
    const offers = [{ type: 'fulltime', status: 'OfferLetterReceived', isFinal: false, packageLpa: 12 }];
    expect(pickFinalOffer(offers).packageLpa).toBe(12);
  });

  it('returns null when two active offers have no final', () => {
    const offers = [
      { type: 'fulltime', status: 'Selected', isFinal: false },
      { type: 'ppo', status: 'Accepted', isFinal: false },
    ];
    expect(pickFinalOffer(offers)).toBeNull();
  });

  it('returns null when only declined or cancelled offers remain', () => {
    const offers = [
      { type: 'fulltime', status: 'Declined', isFinal: false },
      { type: 'fulltime', status: 'CancelledByCompany', isFinal: false },
    ];
    expect(pickFinalOffer(offers)).toBeNull();
  });

  it('ignores internship offers', () => {
    const offers = [
      { type: 'internship', status: 'Accepted', isFinal: true, packageLpa: 5 },
      { type: 'fulltime', status: 'Selected', isFinal: false, packageLpa: 15 },
    ];
    expect(pickFinalOffer(offers).packageLpa).toBe(15);
  });

  it('accepts a ppo Accepted offer as final when it is the only active one', () => {
    const offers = [{ type: 'ppo', status: 'Accepted', isFinal: false, packageLpa: 18 }];
    expect(pickFinalOffer(offers).packageLpa).toBe(18);
  });
});

describe('median / percent / round2', () => {
  it('median of an odd list is the middle value', () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it('median of an even list averages the two middle values', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('median of an empty list is null', () => {
    expect(median([])).toBeNull();
  });

  it('percent uses one decimal and returns 0 when whole is 0', () => {
    expect(percent(1, 3)).toBe(33.3);
    expect(percent(1, 2)).toBe(50);
    expect(percent(5, 0)).toBe(0);
  });

  it('round2 rounds to two decimals', () => {
    expect(round2(12.345)).toBe(12.35);
    expect(round2(12.344)).toBe(12.34);
  });
});

describe('countFunnel (D232)', () => {
  it('counts history-based shortlisted, interviewed and selected', () => {
    const applications = [
      {
        status: 'Applied',
        statusHistory: [{ status: 'Applied' }],
        rounds: [],
      },
      {
        status: 'Rejected',
        statusHistory: [{ status: 'Applied' }, { status: 'Shortlisted' }, { status: 'Rejected' }],
        rounds: [],
      },
      {
        status: 'InRound',
        statusHistory: [{ status: 'Applied' }, { status: 'Shortlisted' }, { status: 'InRound' }],
        rounds: [{ attendance: 'NotRecorded' }],
      },
      {
        status: 'Shortlisted',
        statusHistory: [{ status: 'Applied' }, { status: 'Shortlisted' }],
        rounds: [{ attendance: 'Present' }],
      },
      {
        status: 'Selected',
        statusHistory: [{ status: 'Applied' }, { status: 'Selected' }],
        rounds: [],
      },
      {
        status: 'Rejected',
        statusHistory: [{ status: 'Applied' }, { status: 'Selected' }, { status: 'Rejected' }],
        rounds: [],
      },
    ];

    expect(countFunnel(applications)).toEqual({
      applied: 6,
      shortlisted: 3,
      interviewed: 2,
      selected: 2,
    });
  });

  it('still counts shortlisted after a later Rejected', () => {
    const applications = [
      {
        status: 'Rejected',
        statusHistory: [{ status: 'Applied' }, { status: 'Shortlisted' }, { status: 'Rejected' }],
        rounds: [],
      },
    ];
    expect(countFunnel(applications).shortlisted).toBe(1);
  });
});
