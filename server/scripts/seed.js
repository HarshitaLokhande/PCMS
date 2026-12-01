// Idempotent seed (D9, D20, D34, D90, D292–D295, D320–D321): inserts only what is missing,
// refreshes untouched Draft demo drives, never overwrites edited records or passwords,
// and runs showcase / D320 actions through services so history and audit entries exist.

const logger = require('../src/utils/logger');

if (require.main === module) {
  try {
    require('../src/config/env');
  } catch (err) {
    logger.error(`Configuration error: ${err.message}`);
    process.exit(1);
  }
}

const bcrypt = require('bcryptjs');
const Category = require('../src/models/Category');
const Company = require('../src/models/Company');
const Department = require('../src/models/Department');
const Drive = require('../src/models/Drive');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const StudentProfile = require('../src/models/StudentProfile');
const User = require('../src/models/User');
const Application = require('../src/models/Application');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewExperience = require('../src/models/InterviewExperience');
const InterviewRound = require('../src/models/InterviewRound');
const Offer = require('../src/models/Offer');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const TrainingSession = require('../src/models/TrainingSession');
const { getPolicy, seedDefaultPolicy } = require('../src/services/policyService');
const { createDrive, updateDrive } = require('../src/services/driveService');
const { publish, closeIfExpired, complete } = require('../src/services/driveLifecycleService');
const { apply, withdraw } = require('../src/services/applicationService');
const { changeStatus } = require('../src/services/applicationResultService');
const { createAssignment } = require('../src/services/assignmentService');
const { createRound, createPanel } = require('../src/services/interviewService');
const { addEntries, updateStatus } = require('../src/services/queueService');
const { select: selectOffer, changeStatus: changeOfferStatus } = require('../src/services/offerService');
const { submitExperience, moderate } = require('../src/services/experienceService');
const {
  createSession: createTrainingSession,
  registerForSession,
  markAttendance,
} = require('../src/services/trainingService');
const { getSystemUserId } = require('../src/services/systemUser');
const { AppError } = require('../src/utils/AppError');
const { parseDateToUtc } = require('../src/utils/dates');
const { escapeRegex } = require('../src/utils/escapeRegex');

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const CATEGORIES = ['Technical', 'Management'];

const DEPARTMENTS = ['Information Technology', 'Management Studies'];

// placementStartsAfterSemester is left to the model default (durationSemesters - 2).
const PROGRAMMES = [
  {
    name: 'B.Tech + M.Tech IT (5-year integrated)',
    department: 'Information Technology',
    category: 'Technical',
    durationSemesters: 10,
  },
  { name: 'M.Tech IT (2-year)', department: 'Information Technology', category: 'Technical', durationSemesters: 4 },
  { name: 'MBA (2-year)', department: 'Management Studies', category: 'Management', durationSemesters: 4 },
  {
    name: 'Integrated MBA (5-year)',
    department: 'Management Studies',
    category: 'Management',
    durationSemesters: 10,
  },
];

// Fixed session calendar (kept on purpose). Date-only values are midnight IST → UTC (rule 15, D38).
const SESSION = {
  name: '2026-27',
  eligibleBatches: [2027],
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  guidelinesVersion: 'CPC 2026-27',
};

const DEMO_USERS = [
  { name: 'Dr. Meenal Kulkarni', email: 'admin@pcms.demo', role: 'admin' },
  {
    name: 'Prof. Sanjay Bhosale',
    email: 'po.tech@pcms.demo',
    role: 'po',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Prof. Kavita Nair',
    email: 'po.mgmt@pcms.demo',
    role: 'po',
    department: 'Management Studies',
    category: 'Management',
  },
  // D188 / D205: POs with a category only see assignees in the same category.
  {
    name: 'Amit Pawar',
    email: 'coord1@pcms.demo',
    role: 'coordinator',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Pooja Shinde',
    email: 'coord2@pcms.demo',
    role: 'coordinator',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Rahul Gaikwad',
    email: 'vol1@pcms.demo',
    role: 'volunteer',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Isha More',
    email: 'vol2@pcms.demo',
    role: 'volunteer',
    department: 'Information Technology',
    category: 'Technical',
  },
  { name: 'Suresh Iyer', email: 'training@pcms.demo', role: 'training' },
  { name: 'Aarav Kulkarni', email: 'student1@pcms.demo', role: 'student' },
  { name: 'Neha Joshi', email: 'student2@pcms.demo', role: 'student' },
  { name: 'Rohan Patil', email: 'student3@pcms.demo', role: 'student' },
  { name: 'Sneha Deshmukh', email: 'student4@pcms.demo', role: 'student' },
  { name: 'Karan Mehta', email: 'student5@pcms.demo', role: 'student' },
  { name: 'Divya Rao', email: 'student6@pcms.demo', role: 'student' },
  { name: 'Varun Singh', email: 'student7@pcms.demo', role: 'student' },
  { name: 'Ananya Das', email: 'student8@pcms.demo', role: 'student' },
  { name: 'Ishaan Verma', email: 'student9@pcms.demo', role: 'student' },
  { name: 'Meera Kapoor', email: 'student10@pcms.demo', role: 'student' },
  { name: 'Arjun Nair', email: 'student11@pcms.demo', role: 'student' },
  { name: 'Tanvi Joshi', email: 'student12@pcms.demo', role: 'student' },
];

// Department and category come from the programme (D50). verifiedBy is the PO's email.
const DEMO_PROFILES = [
  {
    email: 'student1@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21001',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 8.4,
    tenthPercent: 88.5,
    twelfthPercent: 85.2,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['JavaScript', 'React', 'Node.js'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student2@pcms.demo',
    programme: 'M.Tech IT (2-year)',
    enrollmentNo: 'IT22002',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 6.9,
    tenthPercent: 72,
    twelfthPercent: 70,
    activeBacklogs: 1,
    clearedBacklogs: 2,
    skills: ['Python', 'SQL'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student3@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21003',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 7.8,
    tenthPercent: 80,
    twelfthPercent: 78,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Java'],
    verifiedBy: null,
  },
  {
    email: 'student4@pcms.demo',
    programme: 'MBA (2-year)',
    enrollmentNo: 'MG22004',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.1,
    tenthPercent: 84,
    twelfthPercent: 82,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Excel', 'Marketing'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student5@pcms.demo',
    programme: 'MBA (2-year)',
    enrollmentNo: 'MG22005',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.0,
    tenthPercent: 82,
    twelfthPercent: 80,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Finance', 'Excel'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student6@pcms.demo',
    programme: 'Integrated MBA (5-year)',
    enrollmentNo: 'MG21006',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 7.9,
    tenthPercent: 81,
    twelfthPercent: 79,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Strategy', 'Communication'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student7@pcms.demo',
    programme: 'M.Tech IT (2-year)',
    enrollmentNo: 'IT22007',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.2,
    tenthPercent: 86,
    twelfthPercent: 84,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Python', 'Machine Learning'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student8@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21008',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 8.9,
    tenthPercent: 91,
    twelfthPercent: 89,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Java', 'Data Structures', 'SQL'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student9@pcms.demo',
    programme: 'M.Tech IT (2-year)',
    enrollmentNo: 'IT22009',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 7.6,
    tenthPercent: 78,
    twelfthPercent: 76,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Java', 'Spring', 'SQL'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student10@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21010',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 7.2,
    tenthPercent: 74,
    twelfthPercent: 72,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Node.js', 'MongoDB'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student11@pcms.demo',
    programme: 'MBA (2-year)',
    enrollmentNo: 'MG22011',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 7.4,
    tenthPercent: 76,
    twelfthPercent: 74,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Operations', 'Excel'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student12@pcms.demo',
    programme: 'Integrated MBA (5-year)',
    enrollmentNo: 'MG21012',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 8.3,
    tenthPercent: 85,
    twelfthPercent: 83,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Consulting', 'Analytics'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
];

const DEMO_COMPANIES = [
  {
    name: 'TechNova Solutions',
    details: 'Product engineering company building web and cloud platforms.',
    contacts: [{ name: 'Priya Sharma', email: 'hr@technova.example', phone: '+91 20 4000 1001' }],
  },
  {
    name: 'DataBridge Analytics',
    details: 'Data engineering and business intelligence consultancy.',
    contacts: [{ name: 'Rahul Mehta', email: 'careers@databridge.example', phone: '+91 22 4000 1002' }],
  },
  {
    name: 'FinEdge Capital',
    details: 'Investment and financial services firm.',
    contacts: [{ name: 'Anita Desai', email: 'campus@finedge.example', phone: '+91 22 4000 1003' }],
  },
  {
    name: 'BrightWave Consulting',
    details: 'Management and strategy consulting firm.',
    contacts: [{ name: 'Vikram Rao', email: 'talent@brightwave.example', phone: '+91 80 4000 1004' }],
  },
  {
    name: 'Orbit Aerospace',
    details: 'Satellite systems and aerospace engineering company.',
    contacts: [{ name: 'Meera Iyer', email: 'hiring@orbitaero.example', phone: '+91 80 4000 1005' }],
  },
  {
    name: 'Nimbus Cloud Systems',
    details: 'Cloud infrastructure and platform engineering company.',
    contacts: [{ name: 'Ankit Shah', email: 'campus@nimbuscloud.example', phone: '+91 80 4000 1006' }],
  },
  {
    name: 'Kestrel Logistics',
    details: 'Supply chain and logistics operations company.',
    contacts: [{ name: 'Ritu Banerjee', email: 'careers@kestrellog.example', phone: '+91 33 4000 1007' }],
  },
];

// D90 / D292: three open demo drives (published). Department and category come from each programme.
const DEMO_DRIVES = [
  {
    company: 'TechNova Solutions',
    roleTitle: 'Software Engineer',
    level: 'department',
    ownerDepartment: 'Information Technology',
    createdBy: 'po.tech@pcms.demo',
    isDream: false,
    packageLpa: 6,
    location: 'Pune',
    requiredSkills: ['JavaScript', 'Node.js'],
    instructions: { dressCode: 'Business formals', venue: 'IT Department Seminar Hall' },
    targets: [
      { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7, minTenth: 60, minTwelfth: 60, maxActiveBacklogs: 0 },
      {
        programme: 'B.Tech + M.Tech IT (5-year integrated)',
        yearOfPassing: 2027,
        minCgpa: 7.5,
        minTenth: 65,
        minTwelfth: 65,
        maxActiveBacklogs: 0,
      },
    ],
  },
  {
    company: 'Orbit Aerospace',
    roleTitle: 'Systems Engineer',
    level: 'university',
    createdBy: 'admin@pcms.demo',
    isDream: true,
    packageLpa: 24,
    location: 'Bengaluru',
    instructions: { dressCode: 'Business formals', venue: 'Central Placement Auditorium' },
    targets: PROGRAMMES.map(({ name }) => ({ programme: name, yearOfPassing: 2027, minCgpa: 6.5 })),
  },
  {
    company: 'FinEdge Capital',
    roleTitle: 'Associate Analyst',
    level: 'university',
    createdBy: 'admin@pcms.demo',
    isDream: false,
    packageLpa: 8,
    location: 'Mumbai',
    instructions: { dressCode: 'Business formals', venue: 'Management Block Conference Room' },
    targets: [
      { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7.0, minTenth: 60, minTwelfth: 60 },
      {
        programme: 'B.Tech + M.Tech IT (5-year integrated)',
        yearOfPassing: 2027,
        minCgpa: 7.0,
        minTenth: 65,
        minTwelfth: 65,
      },
      { programme: 'MBA (2-year)', yearOfPassing: 2027, minCgpa: 6.5, minTenth: 55, minTwelfth: 55, maxActiveBacklogs: 1 },
      {
        programme: 'Integrated MBA (5-year)',
        yearOfPassing: 2027,
        minCgpa: 6.5,
        minTenth: 55,
        minTwelfth: 55,
        maxActiveBacklogs: 1,
      },
    ],
  },
];

const SHOWCASE = {
  company: 'DataBridge Analytics',
  roleTitle: 'Data Analyst',
  level: 'university',
  isDream: false,
  packageLpa: 10,
  location: 'Pune',
  requiredSkills: ['SQL', 'Python', 'Excel'],
  instructions: { dressCode: 'Business formals', venue: 'Data Lab 2' },
  // Criteria make student2 Not Eligible (CGPA / backlogs) while student3 stays Requires Review.
  targets: [
    {
      programme: 'M.Tech IT (2-year)',
      yearOfPassing: 2027,
      minCgpa: 7.5,
      minTenth: 60,
      minTwelfth: 60,
      maxActiveBacklogs: 0,
    },
    {
      programme: 'B.Tech + M.Tech IT (5-year integrated)',
      yearOfPassing: 2027,
      minCgpa: 7.5,
      minTenth: 65,
      minTwelfth: 65,
      maxActiveBacklogs: 0,
    },
  ],
  applicants: [
    { email: 'student1@pcms.demo', expect: 'Eligible' },
    { email: 'student2@pcms.demo', expect: 'NotEligible' },
    { email: 'student3@pcms.demo', expect: 'RequiresReview' },
    { email: 'student7@pcms.demo', expect: 'Eligible' },
    { email: 'student8@pcms.demo', expect: 'Eligible' },
  ],
  // D295: shortlist and queue use student1, student8, student7; student3 stays pending review.
  shortlistEmails: ['student1@pcms.demo', 'student8@pcms.demo', 'student7@pcms.demo'],
  queueEmails: ['student1@pcms.demo', 'student8@pcms.demo', 'student7@pcms.demo'],
  roundName: 'Technical Interview',
  roundLocation: 'Room 101',
  panelName: 'Panel A',
  panelRoom: '101',
};

// D320: extra open Management drive (same date pattern as DEMO_DRIVES).
const BRIGHTWAVE_OPEN = {
  company: 'BrightWave Consulting',
  roleTitle: 'Associate Consultant',
  level: 'department',
  ownerDepartment: 'Management Studies',
  createdBy: 'po.mgmt@pcms.demo',
  isDream: false,
  packageLpa: 7,
  location: 'Mumbai',
  requiredSkills: ['Communication', 'Excel'],
  instructions: { dressCode: 'Business formals', venue: 'Management Seminar Hall' },
  targets: [
    { programme: 'MBA (2-year)', yearOfPassing: 2027, minCgpa: 6.5, minTenth: 55, minTwelfth: 55 },
    {
      programme: 'Integrated MBA (5-year)',
      yearOfPassing: 2027,
      minCgpa: 6.5,
      minTenth: 55,
      minTwelfth: 55,
    },
  ],
};

// D320: Draft only (never published by the seed).
const NIMBUS_DRAFT = {
  company: 'Nimbus Cloud Systems',
  roleTitle: 'Cloud Engineer',
  level: 'department',
  ownerDepartment: 'Information Technology',
  createdBy: 'po.tech@pcms.demo',
  isDream: false,
  packageLpa: 8,
  location: 'Hyderabad',
  requiredSkills: ['AWS', 'Linux'],
  instructions: { dressCode: 'Business casual', venue: 'IT Lab 3' },
  targets: [
    { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7, minTenth: 60, minTwelfth: 60 },
    {
      programme: 'B.Tech + M.Tech IT (5-year integrated)',
      yearOfPassing: 2027,
      minCgpa: 7,
      minTenth: 60,
      minTwelfth: 60,
    },
  ],
};

const KESTREL_CLOSED = {
  company: 'Kestrel Logistics',
  roleTitle: 'Supply Chain Analyst',
  level: 'university',
  createdBy: 'admin@pcms.demo',
  isDream: false,
  packageLpa: 6,
  location: 'Chennai',
  requiredSkills: ['Excel', 'Operations'],
  instructions: { dressCode: 'Business formals', venue: 'Central Auditorium' },
  targets: [
    { programme: 'MBA (2-year)', yearOfPassing: 2027, minCgpa: 6.5, minTenth: 55, minTwelfth: 55 },
    {
      programme: 'Integrated MBA (5-year)',
      yearOfPassing: 2027,
      minCgpa: 6.5,
      minTenth: 55,
      minTwelfth: 55,
    },
  ],
  applicants: ['student4@pcms.demo', 'student12@pcms.demo'],
};

const COMPLETED_BRIGHTWAVE = {
  company: 'BrightWave Consulting',
  roleTitle: 'Business Analyst',
  level: 'university',
  createdBy: 'admin@pcms.demo',
  isDream: false,
  packageLpa: 9,
  location: 'Pune',
  requiredSkills: ['SQL', 'Excel', 'Communication'],
  instructions: { dressCode: 'Business formals', venue: 'Placement Cell Hall' },
  daysBeforeDrive: 30,
  targets: [
    { programme: 'MBA (2-year)', yearOfPassing: 2027, minCgpa: 6.5, minTenth: 55, minTwelfth: 55 },
    {
      programme: 'Integrated MBA (5-year)',
      yearOfPassing: 2027,
      minCgpa: 6.5,
      minTenth: 55,
      minTwelfth: 55,
    },
  ],
  applicants: [
    'student5@pcms.demo',
    'student6@pcms.demo',
    'student11@pcms.demo',
    'student12@pcms.demo',
  ],
  shortlistEmails: [
    'student5@pcms.demo',
    'student6@pcms.demo',
    'student11@pcms.demo',
    'student12@pcms.demo',
  ],
  queueEmails: [
    'student5@pcms.demo',
    'student6@pcms.demo',
    'student11@pcms.demo',
    'student12@pcms.demo',
  ],
  withdrawEmail: 'student11@pcms.demo',
  selectAccepted: 'student5@pcms.demo',
  selectDeclined: 'student6@pcms.demo',
  rejectEmail: 'student12@pcms.demo',
  roundName: 'HR Interview',
  roundLocation: 'Room 201',
  panelName: 'Panel B',
  panelRoom: '201',
};

const COMPLETED_NIMBUS = {
  company: 'Nimbus Cloud Systems',
  roleTitle: 'Backend Developer',
  level: 'department',
  ownerDepartment: 'Information Technology',
  createdBy: 'po.tech@pcms.demo',
  isDream: false,
  packageLpa: 6.5,
  location: 'Bengaluru',
  requiredSkills: ['Java', 'SQL'],
  instructions: { dressCode: 'Business casual', venue: 'IT Seminar Hall' },
  daysBeforeDrive: 45,
  targets: [
    { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7, minTenth: 60, minTwelfth: 60 },
    {
      programme: 'B.Tech + M.Tech IT (5-year integrated)',
      yearOfPassing: 2027,
      minCgpa: 7,
      minTenth: 60,
      minTwelfth: 60,
    },
  ],
  applicants: ['student9@pcms.demo', 'student10@pcms.demo'],
  shortlistEmails: ['student9@pcms.demo', 'student10@pcms.demo'],
  queueEmails: ['student9@pcms.demo', 'student10@pcms.demo'],
  selectAccepted: 'student9@pcms.demo',
  selectCancelled: 'student10@pcms.demo',
  roundName: 'Technical Round',
  roundLocation: 'Room 105',
  panelName: 'Panel C',
  panelRoom: '105',
};

const TRAINING_SESSIONS = [
  {
    title: 'Resume Writing Workshop',
    daysAgoStart: 14,
    durationHours: 2,
    venue: 'Training Hall A',
    capacity: 40,
    withAttendance: true,
    attendanceEmails: ['student1@pcms.demo', 'student4@pcms.demo'],
  },
  {
    title: 'Aptitude Booster Session',
    daysAheadStart: 5,
    durationHours: 3,
    venue: 'Training Hall B',
    capacity: 50,
    registerEmails: ['student1@pcms.demo', 'student4@pcms.demo'],
  },
  {
    title: 'Group Discussion Practice',
    daysAheadStart: 12,
    durationHours: 2,
    venue: 'Soft Skills Lab',
    capacity: 30,
  },
];

const EXPERIENCE_SEEDS = [
  {
    email: 'student5@pcms.demo',
    company: 'BrightWave Consulting',
    role: 'Business Analyst',
    rounds: ['HR', 'Case'],
    topics: ['guesstimates', 'Excel'],
    tips: 'Prepare a structured case framework and revise basic SQL joins.',
    approve: true,
  },
  {
    email: 'student9@pcms.demo',
    company: 'Nimbus Cloud Systems',
    role: 'Backend Developer',
    rounds: ['Technical', 'Managerial'],
    topics: ['REST APIs', 'databases'],
    tips: 'Be ready to walk through a recent backend project end to end.',
    approve: true,
  },
  {
    email: 'student1@pcms.demo',
    company: 'BrightWave Consulting',
    role: 'Business Analyst',
    rounds: ['HR'],
    topics: ['communication'],
    tips: 'Keep answers concise and ask clarifying questions early.',
    approve: false,
  },
];

const COORD_ASSIGNMENTS = [
  {
    email: 'coord1@pcms.demo',
    company: 'DataBridge Analytics',
    roleTitle: 'Data Analyst',
    functions: ['registration_verification', 'results_status'],
    scopeDepartment: 'Information Technology',
  },
  {
    email: 'coord1@pcms.demo',
    company: 'FinEdge Capital',
    roleTitle: 'Associate Analyst',
    functions: ['registration_verification', 'results_status'],
    scopeDepartment: 'Information Technology',
  },
  {
    email: 'coord2@pcms.demo',
    company: 'TechNova Solutions',
    roleTitle: 'Software Engineer',
    functions: ['registration_verification', 'results_status'],
    scopeDepartment: 'Information Technology',
  },
];

function readDemoPassword() {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (password === undefined || password.trim() === '') {
    throw new Error(
      `SEED_DEMO_PASSWORD is not set. Add it to server/.env (at least ${MIN_PASSWORD_LENGTH} characters) before seeding.`
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_DEMO_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  return password;
}

// Loads the record matching `filter`, or saves a new one built from `build()`.
async function findOrCreate(Model, filter, build, counts) {
  const existing = await Model.findOne(filter);
  if (existing) {
    counts.existing += 1;
    return existing;
  }
  const doc = new Model(await build());
  await doc.save();
  counts.created += 1;
  return doc;
}

const newCounts = () => ({ created: 0, existing: 0 });

const exactNameIgnoringCase = (name) => new RegExp(`^${escapeRegex(name)}$`, 'i');

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

function toActor(user) {
  return {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    departmentId: user.departmentId ? String(user.departmentId) : null,
    categoryId: user.categoryId ? String(user.categoryId) : null,
  };
}

// D292: open drives — registration opened 1 hour ago, closes in 3 days, drive date in 10 days.
function openDriveDates(now) {
  return {
    registrationOpensAt: new Date(now.getTime() - HOUR_MS),
    registrationClosesAt: new Date(now.getTime() + 3 * DAY_MS),
    driveDate: new Date(now.getTime() + 10 * DAY_MS),
  };
}

// D292 / D294: showcase — registration already closed yesterday, drive date in 2 days.
// D322: optional liveDriveStart overrides only driveDate (registration stays relative to now).
function showcaseDriveDates(now, liveDriveStart) {
  return {
    registrationOpensAt: new Date(now.getTime() - 5 * DAY_MS),
    registrationClosesAt: new Date(now.getTime() - 1 * DAY_MS),
    driveDate:
      liveDriveStart instanceof Date ? liveDriveStart : new Date(now.getTime() + 2 * DAY_MS),
  };
}

function listEqual(a = [], b = []) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function criteriaEqual(stored, expected) {
  const fields = ['minCgpa', 'minTenth', 'minTwelfth', 'maxActiveBacklogs'];
  return fields.every((field) => (stored[field] ?? null) === (expected[field] ?? null));
}

function driveMatchesTemplate(drive, template, programmesById) {
  if (drive.level !== template.level) return false;
  if (Boolean(drive.isDream) !== Boolean(template.isDream)) return false;
  if ((drive.location ?? '') !== (template.location ?? '')) return false;
  if ((drive.packageLpa ?? null) !== (template.packageLpa ?? null)) return false;
  if (!listEqual(drive.requiredSkills || [], template.requiredSkills || [])) return false;
  if ((drive.targets || []).length !== template.targets.length) return false;

  for (let i = 0; i < template.targets.length; i += 1) {
    const stored = drive.targets[i];
    const expected = template.targets[i];
    const programme = programmesById.get(String(stored.programmeId));
    if (!programme || programme.name !== expected.programme) return false;
    if (stored.yearOfPassing !== expected.yearOfPassing) return false;
    if (!criteriaEqual(stored, expected)) return false;
  }
  return true;
}

function resolveTargetInputs(targets, programmes) {
  return targets.map(({ programme, ...criteria }) => ({
    programmeId: programmes[programme]._id,
    ...criteria,
  }));
}

async function ensureDemoUser(spec, password, departmentIds, categoryIds, counts) {
  const existing = await User.findOne({ email: spec.email }).select('+passwordHash');
  if (!existing) {
    const doc = new User({
      name: spec.name,
      email: spec.email,
      role: spec.role,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      departmentId: spec.department ? departmentIds[spec.department] : undefined,
      categoryId: spec.category ? categoryIds[spec.category] : undefined,
      active: true,
    });
    await doc.save();
    counts.created += 1;
    return doc;
  }

  counts.existing += 1;
  let dirty = false;
  // D293: rename only when the stored name still starts with "Demo ".
  if (typeof existing.name === 'string' && existing.name.startsWith('Demo ') && existing.name !== spec.name) {
    existing.name = spec.name;
    dirty = true;
  }
  // Fill empty department/category only (D188 / D205 for coordinators and volunteers).
  if (!existing.departmentId && spec.department) {
    existing.departmentId = departmentIds[spec.department];
    dirty = true;
  }
  if (!existing.categoryId && spec.category) {
    existing.categoryId = categoryIds[spec.category];
    dirty = true;
  }
  if (dirty) await existing.save();
  return existing;
}

async function systemActor() {
  const systemUser = await User.findById(await getSystemUserId()).lean();
  return toActor(systemUser);
}

// D321: skip one refused item, continue, and report it.
async function trySeedStep(skipped, label, fn) {
  try {
    await fn();
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    skipped.push(`${label}: ${message}`);
    logger.warn(`Seed skipped (${label}): ${message}`);
  }
}

function closedDriveDates(now) {
  return {
    registrationOpensAt: new Date(now.getTime() - 5 * DAY_MS),
    registrationClosesAt: new Date(now.getTime() - 2 * DAY_MS),
    driveDate: new Date(now.getTime() + 4 * DAY_MS),
  };
}

function completedDriveDates(now, daysBeforeDrive) {
  const driveDate = new Date(now.getTime() - daysBeforeDrive * DAY_MS);
  return {
    registrationOpensAt: new Date(driveDate.getTime() - 10 * DAY_MS),
    registrationClosesAt: new Date(driveDate.getTime() - 5 * DAY_MS),
    driveDate,
  };
}

async function advanceQueueToCompleted(system, panelId, now) {
  const entries = await QueueEntry.find({ panelId }).sort({ position: 1, _id: 1 }).lean();
  for (const entry of entries) {
    await updateStatus({
      user: system,
      id: String(entry._id),
      body: { status: 'CalledToWaitingRoom', note: 'Please wait' },
      now,
    });
    await updateStatus({
      user: system,
      id: String(entry._id),
      body: { status: 'Ongoing', note: 'Interview started' },
      now,
    });
    await updateStatus({
      user: system,
      id: String(entry._id),
      body: { status: 'Completed', note: 'Interview finished' },
      now,
    });
  }
}

async function acceptOfferPath(system, offerId, now) {
  const joiningDate = new Date(now.getTime() + 30 * DAY_MS);
  await changeOfferStatus({
    user: system,
    offerId,
    body: { status: 'OfferLetterReceived', joiningDate, note: 'Offer letter issued' },
    now,
  });
  await changeOfferStatus({
    user: system,
    offerId,
    body: { status: 'Accepted', note: 'Accepted during seed' },
    now,
  });
}

async function ensureOpenDrive(template, ctx, now, counts) {
  const companyId = ctx.companies[template.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: template.roleTitle };
  const existing = await Drive.findOne(filter);
  const actor = toActor(ctx.users[template.createdBy]);
  const dates = openDriveDates(now);
  const targetInputs = resolveTargetInputs(template.targets, ctx.programmes);

  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: template.level,
        ownerDepartmentId: template.ownerDepartment ? ctx.departmentIds[template.ownerDepartment] : undefined,
        roleTitle: template.roleTitle,
        location: template.location,
        packageLpa: template.packageLpa,
        requiredSkills: template.requiredSkills || [],
        isDream: template.isDream === true,
        instructions: template.instructions,
        dates,
        targets: targetInputs,
      },
      actor
    );
    await publish(created.id, actor, now);
    counts.created += 1;
    return;
  }

  counts.existing += 1;
  // D293: refresh only an untouched Draft, then publish.
  if (existing.status !== 'Draft') return;
  if (!driveMatchesTemplate(existing, template, ctx.programmesById)) return;

  await updateDrive(String(existing._id), { dates }, actor);
  await publish(String(existing._id), actor, now);
}

async function ensureShowcase(ctx, now, counts, liveDriveStart) {
  const companyId = ctx.companies[SHOWCASE.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: SHOWCASE.roleTitle };
  const existing = await Drive.findOne(filter);
  const systemUser = await User.findById(await getSystemUserId()).lean();
  const systemActor = toActor(systemUser);
  const dates = showcaseDriveDates(now, liveDriveStart);
  // Publish while registration is still open relative to this past clock.
  const publishNow = new Date(now.getTime() - 4 * DAY_MS);
  const applyNow = new Date(now.getTime() - 2 * DAY_MS);

  let driveId;
  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: SHOWCASE.level,
        roleTitle: SHOWCASE.roleTitle,
        location: SHOWCASE.location,
        packageLpa: SHOWCASE.packageLpa,
        requiredSkills: SHOWCASE.requiredSkills,
        isDream: false,
        instructions: SHOWCASE.instructions,
        dates,
        targets: resolveTargetInputs(SHOWCASE.targets, ctx.programmes),
      },
      systemActor
    );
    await publish(created.id, systemActor, publishNow);
    driveId = created.id;
    counts.created += 1;
  } else {
    counts.existing += 1;
    driveId = existing._id;
  }

  if (await Application.exists({ driveId })) return;

  const applicationsByEmail = {};
  for (const { email, expect } of SHOWCASE.applicants) {
    const actor = toActor(ctx.users[email]);
    if (expect === 'NotEligible') {
      try {
        await apply(driveId, actor, applyNow);
        throw new Error(`Expected NotEligible for ${email}, but apply succeeded`);
      } catch (err) {
        if (!(err instanceof AppError) || err.code !== 'NOT_ELIGIBLE') throw err;
      }
      continue;
    }

    const application = await apply(driveId, actor, applyNow);
    applicationsByEmail[email] = application;
  }

  const held = applicationsByEmail['student3@pcms.demo'];
  if (!held || held.review?.status !== 'Pending') {
    throw new Error('Showcase seed expected student3 to be held for review');
  }

  // D295: close by date first, then shortlist (first shortlist moves Closed → InProgress).
  await closeIfExpired(driveId, now);

  for (const email of SHOWCASE.shortlistEmails) {
    const application = applicationsByEmail[email];
    await changeStatus({
      user: systemActor,
      applicationId: application.id,
      status: 'Shortlisted',
      note: 'Showcase shortlist',
      now,
    });
  }

  const round = await createRound({
    user: systemActor,
    body: {
      driveId: String(driveId),
      name: SHOWCASE.roundName,
      mode: 'offline',
      dateTime: dates.driveDate,
      location: SHOWCASE.roundLocation,
    },
    now,
  });

  if (!(await CoordinatorAssignment.exists({ userId: ctx.users['vol1@pcms.demo']._id, driveId }))) {
    await createAssignment({
      user: systemActor,
      body: {
        userId: String(ctx.users['vol1@pcms.demo']._id),
        driveId: String(driveId),
        functions: ['interview_rooms'],
      },
      now,
    });
  }

  const panel = await createPanel({
    user: systemActor,
    body: {
      roundId: round.id,
      name: SHOWCASE.panelName,
      room: SHOWCASE.panelRoom,
      volunteerIds: [String(ctx.users['vol1@pcms.demo']._id)],
    },
    now,
  });

  const studentIds = SHOWCASE.queueEmails.map((email) => String(ctx.users[email]._id));
  const added = await addEntries({
    user: systemActor,
    panelId: panel.id,
    body: { studentIds },
    now,
  });
  if (added.succeeded !== 3) {
    throw new Error(`Showcase queue expected 3 entries, got ${added.succeeded}`);
  }

  const entries = await QueueEntry.find({ panelId: panel.id }).sort({ position: 1, _id: 1 }).lean();
  // Allowed QUEUE transitions: NotArrived → CalledToWaitingRoom → Ongoing.
  await updateStatus({
    user: systemActor,
    id: String(entries[0]._id),
    body: { status: 'CalledToWaitingRoom', note: 'Please wait in the room' },
    now,
  });
  await updateStatus({
    user: systemActor,
    id: String(entries[0]._id),
    body: { status: 'Ongoing', note: 'Interview started' },
    now,
  });
  await updateStatus({
    user: systemActor,
    id: String(entries[1]._id),
    body: { status: 'CalledToWaitingRoom', note: 'Next candidate' },
    now,
  });
  // entries[2] stays NotArrived
}

async function ensureDraftDrive(template, ctx, now, counts) {
  const companyId = ctx.companies[template.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: template.roleTitle };
  const existing = await Drive.findOne(filter);
  if (existing) {
    counts.existing += 1;
    return;
  }

  const actor = toActor(ctx.users[template.createdBy]);
  await createDrive(
    {
      companyId,
      sessionId: ctx.session._id,
      level: template.level,
      ownerDepartmentId: template.ownerDepartment ? ctx.departmentIds[template.ownerDepartment] : undefined,
      roleTitle: template.roleTitle,
      location: template.location,
      packageLpa: template.packageLpa,
      requiredSkills: template.requiredSkills || [],
      isDream: false,
      instructions: template.instructions,
      dates: openDriveDates(now),
      targets: resolveTargetInputs(template.targets, ctx.programmes),
    },
    actor
  );
  counts.created += 1;
}

async function ensureKestrelClosed(ctx, now, counts) {
  const template = KESTREL_CLOSED;
  const companyId = ctx.companies[template.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: template.roleTitle };
  const existing = await Drive.findOne(filter);
  const system = await systemActor();
  const dates = closedDriveDates(now);
  const publishNow = new Date(now.getTime() - 4 * DAY_MS);
  const applyNow = new Date(now.getTime() - 3 * DAY_MS);

  let driveId;
  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: template.level,
        roleTitle: template.roleTitle,
        location: template.location,
        packageLpa: template.packageLpa,
        requiredSkills: template.requiredSkills || [],
        isDream: false,
        instructions: template.instructions,
        dates,
        targets: resolveTargetInputs(template.targets, ctx.programmes),
      },
      system
    );
    await publish(created.id, system, publishNow);
    driveId = created.id;
    counts.created += 1;
  } else {
    counts.existing += 1;
    driveId = existing._id;
  }

  if (await Application.exists({ driveId })) {
    await closeIfExpired(driveId, now);
    return;
  }

  for (const email of template.applicants) {
    await apply(driveId, toActor(ctx.users[email]), applyNow);
  }
  await closeIfExpired(driveId, now);
}

async function ensureCompletedDrive(template, ctx, now, counts) {
  const companyId = ctx.companies[template.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: template.roleTitle };
  const existing = await Drive.findOne(filter);
  const system = await systemActor();
  const actor = toActor(ctx.users[template.createdBy]);
  const dates = completedDriveDates(now, template.daysBeforeDrive);
  const publishNow = new Date(dates.registrationOpensAt.getTime() + HOUR_MS);
  const applyNow = new Date(dates.registrationOpensAt.getTime() + 2 * DAY_MS);
  const closeNow = new Date(dates.registrationClosesAt.getTime() + HOUR_MS);
  const processNow = new Date(dates.driveDate.getTime() - DAY_MS);
  const completeNow = new Date(dates.driveDate.getTime() + DAY_MS);

  let driveId;
  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: template.level,
        ownerDepartmentId: template.ownerDepartment ? ctx.departmentIds[template.ownerDepartment] : undefined,
        roleTitle: template.roleTitle,
        location: template.location,
        packageLpa: template.packageLpa,
        requiredSkills: template.requiredSkills || [],
        isDream: false,
        instructions: template.instructions,
        dates,
        targets: resolveTargetInputs(template.targets, ctx.programmes),
      },
      actor
    );
    await publish(created.id, actor, publishNow);
    driveId = created.id;
    counts.created += 1;
  } else {
    counts.existing += 1;
    driveId = existing._id;
    if (existing.status === 'Completed') return;
  }

  if (await Offer.exists({ driveId })) {
    const drive = await Drive.findById(driveId).lean();
    if (drive && drive.status === 'InProgress') {
      await complete(driveId, system, completeNow);
    }
    return;
  }

  if (!(await Application.exists({ driveId }))) {
    for (const email of template.applicants) {
      await apply(driveId, toActor(ctx.users[email]), applyNow);
    }
  }

  await closeIfExpired(driveId, closeNow);

  const applications = await Application.find({ driveId }).lean();
  const byEmail = Object.fromEntries(applications.map((row) => [row.profileSnapshot.email, row]));

  for (const email of template.shortlistEmails) {
    const application = byEmail[email];
    if (!application || application.status !== 'Applied') continue;
    await changeStatus({
      user: system,
      applicationId: application.id || application._id,
      status: 'Shortlisted',
      note: 'Seed shortlist',
      now: processNow,
    });
  }

  let round = await InterviewRound.findOne({ driveId, name: template.roundName }).lean();
  if (!round) {
    const createdRound = await createRound({
      user: system,
      body: {
        driveId: String(driveId),
        name: template.roundName,
        mode: 'offline',
        dateTime: dates.driveDate,
        location: template.roundLocation,
      },
      now: processNow,
    });
    round = { _id: createdRound.id };
  }

  let panel = await Panel.findOne({ driveId, name: template.panelName }).lean();
  if (!panel) {
    const createdPanel = await createPanel({
      user: system,
      body: {
        roundId: String(round._id),
        name: template.panelName,
        room: template.panelRoom,
        volunteerIds: [],
      },
      now: processNow,
    });
    panel = { _id: createdPanel.id };
  }

  if (!(await QueueEntry.exists({ panelId: panel._id }))) {
    const studentIds = template.queueEmails.map((email) => String(ctx.users[email]._id));
    await addEntries({
      user: system,
      panelId: String(panel._id),
      body: { studentIds },
      now: processNow,
    });
    await advanceQueueToCompleted(system, panel._id, processNow);
  }

  if (template.withdrawEmail) {
    const withdrawn = await Application.findOne({
      driveId,
      studentId: ctx.users[template.withdrawEmail]._id,
      status: { $in: ['Shortlisted', 'InRound', 'Applied'] },
    }).lean();
    if (withdrawn) {
      await withdraw(String(withdrawn._id), { note: 'Withdrew mid-process' }, toActor(ctx.users[template.withdrawEmail]), processNow);
    }
  }

  if (template.selectAccepted) {
    const application = await Application.findOne({
      driveId,
      studentId: ctx.users[template.selectAccepted]._id,
      status: { $in: ['Shortlisted', 'InRound'] },
    }).lean();
    if (application) {
      const { offer } = await selectOffer({
        user: system,
        applicationId: String(application._id),
        body: { type: 'fulltime', note: 'Selected in seed' },
        now: processNow,
      });
      await acceptOfferPath(system, offer.id || String(offer._id), processNow);
    }
  }

  if (template.selectDeclined) {
    const application = await Application.findOne({
      driveId,
      studentId: ctx.users[template.selectDeclined]._id,
      status: { $in: ['Shortlisted', 'InRound'] },
    }).lean();
    if (application) {
      const { offer } = await selectOffer({
        user: system,
        applicationId: String(application._id),
        body: { type: 'fulltime', note: 'Selected in seed' },
        now: processNow,
      });
      await changeOfferStatus({
        user: system,
        offerId: offer.id || String(offer._id),
        body: { status: 'Declined', reason: 'Declined the offer during seed' },
        now: processNow,
      });
    }
  }

  if (template.selectCancelled) {
    const application = await Application.findOne({
      driveId,
      studentId: ctx.users[template.selectCancelled]._id,
      status: { $in: ['Shortlisted', 'InRound'] },
    }).lean();
    if (application) {
      const { offer } = await selectOffer({
        user: system,
        applicationId: String(application._id),
        body: { type: 'fulltime', note: 'Selected in seed' },
        now: processNow,
      });
      await changeOfferStatus({
        user: system,
        offerId: offer.id || String(offer._id),
        body: { status: 'CancelledByCompany', reason: 'Company withdrew the offer' },
        now: processNow,
      });
    }
  }

  if (template.rejectEmail) {
    const application = await Application.findOne({
      driveId,
      studentId: ctx.users[template.rejectEmail]._id,
      status: { $in: ['Shortlisted', 'InRound', 'Applied'] },
    }).lean();
    if (application) {
      await changeStatus({
        user: system,
        applicationId: String(application._id),
        status: 'Rejected',
        note: 'Not selected',
        now: processNow,
      });
    }
  }

  const drive = await Drive.findById(driveId).lean();
  if (drive && drive.status === 'InProgress') {
    await complete(driveId, system, completeNow);
  }
}

async function ensureCoordinatorAssignments(ctx, now, counts) {
  const system = await systemActor();
  for (const spec of COORD_ASSIGNMENTS) {
    const company = ctx.companies[spec.company];
    const drive = await Drive.findOne({
      companyId: company._id,
      sessionId: ctx.session._id,
      roleTitle: spec.roleTitle,
    }).lean();
    if (!drive) throw new Error(`Drive missing for assignment ${spec.email} / ${spec.roleTitle}`);

    const userId = ctx.users[spec.email]._id;
    if (await CoordinatorAssignment.exists({ userId, driveId: drive._id })) {
      counts.existing += 1;
      continue;
    }

    await createAssignment({
      user: system,
      body: {
        userId: String(userId),
        driveId: String(drive._id),
        functions: spec.functions,
        scope: { departmentId: String(ctx.departmentIds[spec.scopeDepartment]) },
      },
      now,
    });
    counts.created += 1;
  }
}

async function ensureExperiences(ctx, now, counts) {
  const year = now.getUTCFullYear();
  const training = toActor(ctx.users['training@pcms.demo']);

  for (const spec of EXPERIENCE_SEEDS) {
    const author = ctx.users[spec.email];
    const existing = await InterviewExperience.findOne({
      authorId: author._id,
      company: spec.company,
      role: spec.role,
    }).lean();
    if (existing) {
      counts.existing += 1;
      continue;
    }

    const created = await submitExperience({
      user: toActor(author),
      body: {
        company: spec.company,
        role: spec.role,
        year,
        rounds: spec.rounds,
        topics: spec.topics,
        tips: spec.tips,
        anonymous: true,
      },
      now,
    });
    counts.created += 1;

    if (spec.approve) {
      await moderate({
        user: training,
        id: created.id,
        body: { action: 'approve', reason: 'Approved for the demo feed' },
        now,
      });
    }
  }
}

async function ensureTrainingSessions(ctx, now, counts) {
  const training = toActor(ctx.users['training@pcms.demo']);

  for (const spec of TRAINING_SESSIONS) {
    let session = await TrainingSession.findOne({ title: spec.title }).lean();
    if (!session) {
      const start = spec.daysAgoStart != null
        ? new Date(now.getTime() - spec.daysAgoStart * DAY_MS)
        : new Date(now.getTime() + spec.daysAheadStart * DAY_MS);
      const end = new Date(start.getTime() + spec.durationHours * HOUR_MS);
      session = await createTrainingSession({
        user: training,
        body: {
          title: spec.title,
          schedule: { start, end },
          venue: spec.venue,
          capacity: spec.capacity,
        },
        now,
      });
      counts.created += 1;
      session = { _id: session.id, ...session, schedule: { start, end }, attendees: [] };
    } else {
      counts.existing += 1;
    }

    const sessionId = String(session.id || session._id);
    const registerNow =
      spec.daysAgoStart != null
        ? new Date(session.schedule.start.getTime() - DAY_MS)
        : now;

    for (const email of spec.registerEmails || []) {
      const student = toActor(ctx.users[email]);
      const already = (session.attendees || []).some((row) => sameId(row.userId, student.id));
      if (already) continue;
      try {
        await registerForSession({ user: student, id: sessionId, now: registerNow });
      } catch (err) {
        if (!(err instanceof AppError) || err.code !== 'CONFLICT') throw err;
      }
    }

    if (spec.withAttendance) {
      const reloaded = await TrainingSession.findById(sessionId).lean();
      const needRegister = (spec.attendanceEmails || []).filter(
        (email) => !(reloaded.attendees || []).some((row) => sameId(row.userId, ctx.users[email]._id))
      );
      for (const email of needRegister) {
        await registerForSession({
          user: toActor(ctx.users[email]),
          id: sessionId,
          now: new Date(reloaded.schedule.start.getTime() - DAY_MS),
        });
      }
      const afterReg = await TrainingSession.findById(sessionId).lean();
      const unmarked = (spec.attendanceEmails || [])
        .map((email) => ctx.users[email])
        .filter((user) => {
          const row = (afterReg.attendees || []).find((entry) => sameId(entry.userId, user._id));
          return row && row.attended !== true;
        })
        .map((user) => String(user._id));
      if (unmarked.length > 0) {
        await markAttendance({
          user: training,
          id: sessionId,
          body: { userIds: unmarked, attended: true },
          now: new Date(afterReg.schedule.start.getTime() + HOUR_MS),
        });
      }
    }
  }
}

async function seedAll(now = new Date(), options = {}) {
  const password = readDemoPassword();
  const clock = now instanceof Date ? now : new Date(now);
  const liveDriveStart =
    options.liveDriveStart instanceof Date ? options.liveDriveStart : undefined;

  const skipped = [];
  const summary = {
    policyRules: newCounts(),
    categories: newCounts(),
    departments: newCounts(),
    programmes: newCounts(),
    sessions: newCounts(),
    users: newCounts(),
    profiles: newCounts(),
    companies: newCounts(),
    drives: newCounts(),
    assignments: newCounts(),
    experiences: newCounts(),
    trainingSessions: newCounts(),
  };

  const policy = await seedDefaultPolicy();
  summary.policyRules = { created: policy.inserted, existing: policy.skipped };

  const categoryIds = {};
  for (const name of CATEGORIES) {
    const doc = await findOrCreate(Category, { name }, () => ({ name }), summary.categories);
    categoryIds[name] = doc._id;
  }

  const departmentIds = {};
  for (const name of DEPARTMENTS) {
    const doc = await findOrCreate(Department, { name }, () => ({ name }), summary.departments);
    departmentIds[name] = doc._id;
  }

  const programmes = {};
  for (const { name, department, category, durationSemesters } of PROGRAMMES) {
    const departmentId = departmentIds[department];
    programmes[name] = await findOrCreate(
      Programme,
      { departmentId, name },
      () => ({ name, departmentId, categoryId: categoryIds[category], durationSemesters }),
      summary.programmes
    );
  }
  const programmesById = new Map(Object.values(programmes).map((doc) => [String(doc._id), doc]));

  const session = await findOrCreate(
    Session,
    { name: SESSION.name },
    () => ({
      ...SESSION,
      startDate: parseDateToUtc(SESSION.startDate),
      endDate: parseDateToUtc(SESSION.endDate),
    }),
    summary.sessions
  );

  const users = {};
  for (const spec of DEMO_USERS) {
    users[spec.email] = await ensureDemoUser(spec, password, departmentIds, categoryIds, summary.users);
  }

  for (const { email, programme, verifiedBy, ...values } of DEMO_PROFILES) {
    const user = users[email];
    const { _id: programmeId, departmentId, categoryId } = programmes[programme];
    const profile = await findOrCreate(
      StudentProfile,
      { userId: user._id },
      () => ({
        ...values,
        userId: user._id,
        programmeId,
        departmentId,
        categoryId,
        verified: Boolean(verifiedBy),
        verifiedBy: verifiedBy ? users[verifiedBy]._id : undefined,
        verifiedAt: verifiedBy ? clock : undefined,
        declaration: { sessionId: session._id, choice: 'agree', at: clock },
      }),
      summary.profiles
    );

    if (!user.departmentId || !user.categoryId) {
      if (!user.departmentId) user.departmentId = profile.departmentId;
      if (!user.categoryId) user.categoryId = profile.categoryId;
      await user.save();
    }
  }

  const companies = {};
  for (const { name, details, contacts } of DEMO_COMPANIES) {
    companies[name] = await findOrCreate(
      Company,
      { name: exactNameIgnoringCase(name) },
      () => ({ name, details, contacts }),
      summary.companies
    );
  }

  // Policy is loaded so missing registrationWindowDays still fails loudly for other paths (rule 3).
  const { registrationWindowDays } = await getPolicy();
  if (typeof registrationWindowDays !== 'number' || !Number.isFinite(registrationWindowDays)) {
    throw new Error('The registrationWindowDays policy setting is missing');
  }

  const ctx = { users, companies, programmes, programmesById, departmentIds, session };

  for (const template of DEMO_DRIVES) {
    await ensureOpenDrive(template, ctx, clock, summary.drives);
  }

  await ensureShowcase(ctx, clock, summary.drives, liveDriveStart);

  // D320 extras (D321: skip a refused item and continue).
  await trySeedStep(skipped, 'BrightWave open drive', () =>
    ensureOpenDrive(BRIGHTWAVE_OPEN, ctx, clock, summary.drives)
  );
  await trySeedStep(skipped, 'Nimbus draft drive', () =>
    ensureDraftDrive(NIMBUS_DRAFT, ctx, clock, summary.drives)
  );
  await trySeedStep(skipped, 'Kestrel closed drive', () =>
    ensureKestrelClosed(ctx, clock, summary.drives)
  );
  await trySeedStep(skipped, 'BrightWave completed drive', () =>
    ensureCompletedDrive(COMPLETED_BRIGHTWAVE, ctx, clock, summary.drives)
  );
  await trySeedStep(skipped, 'Nimbus completed drive', () =>
    ensureCompletedDrive(COMPLETED_NIMBUS, ctx, clock, summary.drives)
  );
  await trySeedStep(skipped, 'Coordinator assignments', () =>
    ensureCoordinatorAssignments(ctx, clock, summary.assignments)
  );
  await trySeedStep(skipped, 'Interview experiences', () =>
    ensureExperiences(ctx, clock, summary.experiences)
  );
  await trySeedStep(skipped, 'Training sessions', () =>
    ensureTrainingSessions(ctx, clock, summary.trainingSessions)
  );

  summary.skipped = skipped;
  if (skipped.length > 0) {
    logger.warn(`Seed finished with ${skipped.length} skipped item(s) under D321.`);
  }

  return summary;
}

function printSummary(summary) {
  for (const [type, value] of Object.entries(summary)) {
    if (type === 'skipped') {
      if (value.length > 0) logger.info(`skipped: ${value.join(' | ')}`);
      continue;
    }
    logger.info(`${type}: ${value.created} created, ${value.existing} already present.`);
  }
}

async function main() {
  const { connectDB, disconnectDB } = require('../src/config/db');
  let exitCode = 0;
  try {
    readDemoPassword();
    await connectDB();
    // D322: viva demo — pin showcase drive/round to 2 Dec 2026 14:00 IST until 22:00 IST that day.
    const vivaCutoff = new Date('2026-12-02T16:30:00.000Z');
    if (new Date() < vivaCutoff) {
      printSummary(
        await seedAll(new Date(), { liveDriveStart: new Date('2026-12-02T08:30:00.000Z') })
      );
    } else {
      printSummary(await seedAll());
    }
  } catch (err) {
    logger.error(`Seed failed: ${err.message}`);
    exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
  process.exit(exitCode);
}

if (require.main === module) {
  main();
}

module.exports = { seedAll };
