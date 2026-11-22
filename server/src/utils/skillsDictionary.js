// Bounded skill dictionary for resume parsing and job match (RES-2, RES-3, D254, D255).
// Detection uses fixed, escaped patterns only (no unbounded or catastrophic regex).

const { escapeRegex } = require('./escapeRegex');

const MAX_DETECT = 30;
const MAX_SCAN_CHARS = 20000;

const SKILLS = Object.freeze([
  // Languages
  { name: 'Python', synonyms: ['py'] },
  { name: 'Java', synonyms: [] },
  { name: 'JavaScript', synonyms: ['js', 'javascript'] },
  { name: 'TypeScript', synonyms: ['ts'] },
  { name: 'C', synonyms: [] },
  { name: 'C++', synonyms: ['cpp', 'c plus plus'] },
  { name: 'C#', synonyms: ['csharp', 'c sharp'] },
  { name: 'Go', synonyms: ['golang'] },
  { name: 'Rust', synonyms: [] },
  { name: 'Kotlin', synonyms: [] },
  { name: 'Swift', synonyms: [] },
  { name: 'PHP', synonyms: [] },
  { name: 'Ruby', synonyms: [] },
  { name: 'Scala', synonyms: [] },
  { name: 'R', synonyms: [] },
  { name: 'MATLAB', synonyms: ['matlab'] },
  { name: 'Perl', synonyms: [] },
  { name: 'Dart', synonyms: [] },
  { name: 'Objective-C', synonyms: ['objective c', 'objc'] },
  { name: 'Bash', synonyms: ['shell scripting', 'shell script'] },
  { name: 'PowerShell', synonyms: [] },
  { name: 'SQL', synonyms: [] },
  { name: 'HTML', synonyms: ['html5'] },
  { name: 'CSS', synonyms: ['css3'] },
  { name: 'Sass', synonyms: ['scss'] },
  // Web / frontend
  { name: 'React', synonyms: ['reactjs', 'react.js'] },
  { name: 'Angular', synonyms: ['angularjs'] },
  { name: 'Vue.js', synonyms: ['vue', 'vuejs'] },
  { name: 'Next.js', synonyms: ['nextjs', 'next'] },
  { name: 'Nuxt.js', synonyms: ['nuxt', 'nuxtjs'] },
  { name: 'Svelte', synonyms: [] },
  { name: 'Redux', synonyms: [] },
  { name: 'jQuery', synonyms: ['jquery'] },
  { name: 'Bootstrap', synonyms: [] },
  { name: 'Tailwind CSS', synonyms: ['tailwind', 'tailwindcss'] },
  { name: 'Material UI', synonyms: ['mui', 'material-ui'] },
  { name: 'Webpack', synonyms: [] },
  { name: 'Vite', synonyms: [] },
  { name: 'GraphQL', synonyms: [] },
  { name: 'REST API', synonyms: ['rest', 'restful', 'rest apis'] },
  { name: 'WebSockets', synonyms: ['websocket', 'socket.io', 'socketio'] },
  // Backend / runtime
  { name: 'Node.js', synonyms: ['node', 'nodejs'] },
  { name: 'Express', synonyms: ['expressjs', 'express.js'] },
  { name: 'NestJS', synonyms: ['nest.js', 'nest'] },
  { name: 'Django', synonyms: [] },
  { name: 'Flask', synonyms: [] },
  { name: 'FastAPI', synonyms: [] },
  { name: 'Spring Boot', synonyms: ['springboot', 'spring'] },
  { name: 'ASP.NET', synonyms: ['aspnet', 'asp.net'] },
  { name: '.NET', synonyms: ['dotnet', 'dot net'] },
  { name: 'Laravel', synonyms: [] },
  { name: 'Ruby on Rails', synonyms: ['rails', 'ror'] },
  { name: 'Hibernate', synonyms: [] },
  { name: 'Microservices', synonyms: ['micro service', 'micro-services'] },
  // Data / ML
  { name: 'Machine Learning', synonyms: ['ml'] },
  { name: 'Deep Learning', synonyms: ['dl'] },
  { name: 'Artificial Intelligence', synonyms: ['ai'] },
  { name: 'Data Science', synonyms: [] },
  { name: 'Data Analysis', synonyms: ['data analytics'] },
  { name: 'Data Structures', synonyms: ['dsa'] },
  { name: 'Algorithms', synonyms: [] },
  { name: 'Natural Language Processing', synonyms: ['nlp'] },
  { name: 'Computer Vision', synonyms: [] },
  { name: 'TensorFlow', synonyms: [] },
  { name: 'PyTorch', synonyms: [] },
  { name: 'Scikit-learn', synonyms: ['sklearn', 'scikit learn'] },
  { name: 'Pandas', synonyms: [] },
  { name: 'NumPy', synonyms: ['numpy'] },
  { name: 'Matplotlib', synonyms: [] },
  { name: 'Seaborn', synonyms: [] },
  { name: 'Apache Spark', synonyms: ['spark', 'pyspark'] },
  { name: 'Hadoop', synonyms: [] },
  { name: 'Kafka', synonyms: ['apache kafka'] },
  { name: 'Airflow', synonyms: ['apache airflow'] },
  { name: 'ETL', synonyms: [] },
  { name: 'Statistics', synonyms: [] },
  // Cloud / DevOps
  { name: 'AWS', synonyms: ['amazon web services'] },
  { name: 'Azure', synonyms: ['microsoft azure'] },
  { name: 'Google Cloud', synonyms: ['gcp', 'google cloud platform'] },
  { name: 'Docker', synonyms: [] },
  { name: 'Kubernetes', synonyms: ['k8s'] },
  { name: 'Terraform', synonyms: [] },
  { name: 'Ansible', synonyms: [] },
  { name: 'Jenkins', synonyms: [] },
  { name: 'CI/CD', synonyms: ['cicd', 'ci cd', 'continuous integration'] },
  { name: 'Linux', synonyms: [] },
  { name: 'Nginx', synonyms: [] },
  { name: 'Apache', synonyms: ['apache http'] },
  { name: 'Serverless', synonyms: [] },
  { name: 'Lambda', synonyms: ['aws lambda'] },
  // Databases
  { name: 'MongoDB', synonyms: ['mongo', 'mongo db'] },
  { name: 'MySQL', synonyms: [] },
  { name: 'PostgreSQL', synonyms: ['postgres', 'postgresql'] },
  { name: 'SQLite', synonyms: [] },
  { name: 'Oracle', synonyms: ['oracle db'] },
  { name: 'SQL Server', synonyms: ['mssql', 'microsoft sql server'] },
  { name: 'Redis', synonyms: [] },
  { name: 'Cassandra', synonyms: ['apache cassandra'] },
  { name: 'Elasticsearch', synonyms: [] },
  { name: 'Firebase', synonyms: [] },
  { name: 'DynamoDB', synonyms: [] },
  { name: 'Neo4j', synonyms: [] },
  // Tools / VCS / IDEs
  { name: 'Git', synonyms: [] },
  { name: 'GitHub', synonyms: [] },
  { name: 'GitLab', synonyms: [] },
  { name: 'Bitbucket', synonyms: [] },
  { name: 'Jira', synonyms: [] },
  { name: 'Confluence', synonyms: [] },
  { name: 'Postman', synonyms: [] },
  { name: 'Swagger', synonyms: ['openapi'] },
  { name: 'Figma', synonyms: [] },
  { name: 'VS Code', synonyms: ['vscode', 'visual studio code'] },
  { name: 'IntelliJ IDEA', synonyms: ['intellij'] },
  { name: 'Eclipse', synonyms: [] },
  { name: 'Maven', synonyms: [] },
  { name: 'Gradle', synonyms: [] },
  { name: 'npm', synonyms: [] },
  { name: 'Yarn', synonyms: [] },
  { name: 'Make', synonyms: ['makefile'] },
  // Testing
  { name: 'Unit Testing', synonyms: ['unit test', 'unit tests'] },
  { name: 'Integration Testing', synonyms: ['integration test', 'integration tests'] },
  { name: 'Jest', synonyms: [] },
  { name: 'Mocha', synonyms: [] },
  { name: 'Cypress', synonyms: [] },
  { name: 'Selenium', synonyms: [] },
  { name: 'Playwright', synonyms: [] },
  { name: 'JUnit', synonyms: [] },
  { name: 'PyTest', synonyms: ['pytest'] },
  { name: 'TestNG', synonyms: [] },
  { name: 'TDD', synonyms: ['test driven development'] },
  // Soft skills
  { name: 'Communication', synonyms: ['communication skills'] },
  { name: 'Leadership', synonyms: [] },
  { name: 'Teamwork', synonyms: ['team work', 'collaboration'] },
  { name: 'Problem Solving', synonyms: ['problem-solving'] },
  { name: 'Time Management', synonyms: [] },
  { name: 'Critical Thinking', synonyms: [] },
  { name: 'Presentation', synonyms: ['public speaking'] },
  { name: 'Adaptability', synonyms: [] },
  { name: 'Creativity', synonyms: [] },
  { name: 'Negotiation', synonyms: [] },
  // Management / domain
  { name: 'Excel', synonyms: ['microsoft excel', 'ms excel'] },
  { name: 'Power BI', synonyms: ['powerbi', 'power-bi'] },
  { name: 'Tableau', synonyms: [] },
  { name: 'Tally', synonyms: ['tally erp', 'tallyprime'] },
  { name: 'Marketing', synonyms: ['digital marketing'] },
  { name: 'Finance', synonyms: ['financial analysis'] },
  { name: 'Accounting', synonyms: [] },
  { name: 'SEO', synonyms: ['search engine optimization'] },
  { name: 'SEM', synonyms: [] },
  { name: 'Content Writing', synonyms: [] },
  { name: 'Project Management', synonyms: [] },
  { name: 'Agile', synonyms: [] },
  { name: 'Scrum', synonyms: [] },
  { name: 'Kanban', synonyms: [] },
  { name: 'Business Analysis', synonyms: [] },
  { name: 'Product Management', synonyms: [] },
  { name: 'HR Management', synonyms: ['human resources'] },
  { name: 'Supply Chain', synonyms: ['supply chain management'] },
  { name: 'Operations Management', synonyms: [] },
  { name: 'Risk Management', synonyms: [] },
  { name: 'Salesforce', synonyms: [] },
  { name: 'SAP', synonyms: [] },
  { name: 'ERP', synonyms: [] },
  { name: 'CRM', synonyms: [] },
  // Mobile / other
  { name: 'Android', synonyms: [] },
  { name: 'iOS', synonyms: [] },
  { name: 'React Native', synonyms: ['reactnative'] },
  { name: 'Flutter', synonyms: [] },
  { name: 'Unity', synonyms: [] },
  { name: 'Blockchain', synonyms: [] },
  { name: 'Cybersecurity', synonyms: ['cyber security', 'infosec'] },
  { name: 'Networking', synonyms: ['computer networks'] },
  { name: 'Operating Systems', synonyms: ['os'] },
  { name: 'OOPs', synonyms: ['oop', 'object oriented programming'] },
  { name: 'System Design', synonyms: [] },
  { name: 'UML', synonyms: [] },
]);

for (const entry of SKILLS) {
  Object.freeze(entry);
  Object.freeze(entry.synonyms);
}

const lookup = new Map();
for (const entry of SKILLS) {
  lookup.set(entry.name.toLowerCase(), entry.name);
  for (const synonym of entry.synonyms) {
    lookup.set(String(synonym).toLowerCase(), entry.name);
  }
}

function cleanInput(text) {
  return String(text ?? '').trim();
}

function canonicalSkill(text) {
  const cleaned = cleanInput(text);
  if (!cleaned) return cleaned;
  return lookup.get(cleaned.toLowerCase()) || cleaned;
}

function canonicalKey(text) {
  return canonicalSkill(text).toLowerCase();
}

// Whole-token match with fixed delimiters. Special characters in names (C++, C#, .NET, Node.js)
// are escaped; alphanumeric runs on either side block partial matches such as Go in Google.
// Longer hits win overlapping shorter ones (so "C++" is not also counted as "C").
function buildDetector(term) {
  const escaped = escapeRegex(term);
  return new RegExp(`(^|[^A-Za-z0-9])(${escaped})(?=[^A-Za-z0-9]|$)`, 'gi');
}

const detectors = SKILLS.map((entry, order) => ({
  name: entry.name,
  order,
  terms: [entry.name, ...entry.synonyms].map((term) => ({
    term,
    pattern: buildDetector(term),
  })),
}));

function detectSkills(text) {
  const source = String(text ?? '').slice(0, MAX_SCAN_CHARS);
  const hits = [];

  for (const { name, order, terms } of detectors) {
    for (const { pattern } of terms) {
      pattern.lastIndex = 0;
      let match = pattern.exec(source);
      while (match) {
        const prefix = match[1] || '';
        const matchedTerm = match[2] || '';
        const start = match.index + prefix.length;
        const end = start + matchedTerm.length;
        hits.push({ name, order, start, end, len: matchedTerm.length });
        if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
        match = pattern.exec(source);
      }
    }
  }

  hits.sort((a, b) => b.len - a.len || a.start - b.start || a.order - b.order);
  const taken = [];
  const chosen = new Map();
  for (const hit of hits) {
    if (taken.some((span) => hit.start < span.end && hit.end > span.start)) continue;
    taken.push({ start: hit.start, end: hit.end });
    if (!chosen.has(hit.name)) chosen.set(hit.name, hit.order);
  }

  return [...chosen.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name)
    .slice(0, MAX_DETECT);
}

module.exports = {
  SKILLS,
  canonicalSkill,
  canonicalKey,
  detectSkills,
  MAX_DETECT,
  MAX_SCAN_CHARS,
};
