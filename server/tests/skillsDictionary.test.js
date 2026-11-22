const {
  canonicalSkill,
  canonicalKey,
  detectSkills,
  MAX_DETECT,
  MAX_SCAN_CHARS,
  SKILLS,
} = require('../src/utils/skillsDictionary');

describe('skillsDictionary (RES-2, D254)', () => {
  describe('canonicalSkill / canonicalKey', () => {
    it('maps synonyms and case to the canonical name', () => {
      expect(canonicalSkill('js')).toBe('JavaScript');
      expect(canonicalSkill('JS')).toBe('JavaScript');
      expect(canonicalSkill('  reactjs ')).toBe('React');
      expect(canonicalSkill('node')).toBe('Node.js');
      expect(canonicalSkill('mongo db')).toBe('MongoDB');
      expect(canonicalSkill('ml')).toBe('Machine Learning');
      expect(canonicalKey('JS')).toBe('javascript');
      expect(canonicalKey('JavaScript')).toBe('javascript');
    });

    it('returns the cleaned input for unknown words', () => {
      expect(canonicalSkill('  QuantumWidget  ')).toBe('QuantumWidget');
      expect(canonicalKey('QuantumWidget')).toBe('quantumwidget');
    });
  });

  describe('detectSkills', () => {
    it('detects C++, C#, .NET, Node.js and multi-word names', () => {
      const text = 'Experienced in C++, C#, .NET and Node.js plus machine learning.';
      const found = detectSkills(text);
      expect(found).toEqual(
        expect.arrayContaining(['C++', 'C#', '.NET', 'Node.js', 'Machine Learning'])
      );
    });

    it('matches whole words only', () => {
      expect(detectSkills('Javascripting is fun')).not.toContain('JavaScript');
      expect(detectSkills('I work at Google every day')).not.toContain('Go');
      expect(detectSkills('I use JavaScript daily')).toContain('JavaScript');
      expect(detectSkills('Go is great')).toContain('Go');
    });

    it('returns each skill once in dictionary order', () => {
      const found = detectSkills('React React reactjs JavaScript js React');
      const reactIndex = found.indexOf('React');
      const jsIndex = found.indexOf('JavaScript');
      expect(reactIndex).toBeGreaterThanOrEqual(0);
      expect(jsIndex).toBeGreaterThanOrEqual(0);
      expect(found.filter((s) => s === 'React')).toHaveLength(1);
      expect(found.filter((s) => s === 'JavaScript')).toHaveLength(1);
      expect(jsIndex).toBeLessThan(reactIndex);
    });

    it('caps suggestions at 30', () => {
      const names = SKILLS.slice(0, 40).map((s) => s.name);
      const found = detectSkills(names.join(' , '));
      expect(found.length).toBe(MAX_DETECT);
      expect(found.length).toBeLessThanOrEqual(30);
    });

    it('finishes quickly on a 20000-character input of repeated text', () => {
      const chunk = 'JavaScript React Node.js Python Docker AWS MongoDB Git ';
      const text = chunk.repeat(Math.ceil(MAX_SCAN_CHARS / chunk.length) + 2);
      expect(text.length).toBeGreaterThan(MAX_SCAN_CHARS);
      const start = Date.now();
      const found = detectSkills(text);
      const elapsed = Date.now() - start;
      expect(found).toEqual(
        expect.arrayContaining(['JavaScript', 'React', 'Node.js', 'Python', 'Docker', 'AWS', 'MongoDB', 'Git'])
      );
      expect(elapsed).toBeLessThan(2000);
    });
  });
});
