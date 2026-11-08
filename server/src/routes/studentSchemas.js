const { z } = require('zod');
const { DECLARATION_CHOICES } = require('../models/enums');
const { objectIdSchema, paginationQuerySchema, activeQueryField } = require('../utils/zodHelpers');

const ENROLLMENT_PATTERN = /^[A-Za-z0-9/_.-]+$/;
const TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/;

const MAX_SKILLS = 30;
const MAX_PROJECTS = 10;
const MAX_LINKS = 10;

// D52: only http and https, so javascript:, data: and similar links can never be stored.
const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

const hasAtMostTwoDecimals = (value) => TWO_DECIMALS_PATTERN.test(String(value));
const TWO_DECIMALS = { error: 'At most 2 decimal places' };

const httpUrlField = z
  .string()
  .trim()
  .max(300)
  .refine(isHttpUrl, { error: 'Must be an http or https URL' });

const nameField = z.string().trim().min(2).max(100);

// D50: stored uppercase, so uniqueness ignores case.
const enrollmentNoField = z
  .string()
  .trim()
  .min(3)
  .max(40)
  .regex(ENROLLMENT_PATTERN, 'Use only letters, digits and / _ - .')
  .transform((value) => value.toUpperCase());

const batchField = z.number().int().min(2000).max(2100);
const completedSemestersField = z.number().int().min(0).max(20);
const cgpaField = z.number().min(0).max(10).refine(hasAtMostTwoDecimals, TWO_DECIMALS);
const percentField = z.number().min(0).max(100).refine(hasAtMostTwoDecimals, TWO_DECIMALS);
const backlogsField = z.number().int().min(0).max(50);

const dedupeIgnoringCase = (values) => {
  const seen = new Set();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const skillsField = z
  .array(z.string().trim().min(1).max(50))
  .max(MAX_SKILLS)
  .transform(dedupeIgnoringCase);

const projectField = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  link: httpUrlField.optional(),
});

const projectsField = z.array(projectField).max(MAX_PROJECTS);
const linksField = z.array(httpUrlField).max(MAX_LINKS);

const userIdParamsSchema = z.object({ userId: objectIdSchema });

// Not strict: server-controlled fields such as verified, role or departmentId are dropped, never read.
const createProfileSchema = z.object({
  enrollmentNo: enrollmentNoField,
  programmeId: objectIdSchema,
  batch: batchField,
  completedSemesters: completedSemestersField,
  cgpa: cgpaField,
  tenthPercent: percentField,
  twelfthPercent: percentField,
  activeBacklogs: backlogsField.default(0),
  clearedBacklogs: backlogsField.default(0),
  skills: skillsField.optional(),
  projects: projectsField.optional(),
  links: linksField.optional(),
});

const updateProfileSchema = z
  .strictObject({
    name: nameField.optional(),
    enrollmentNo: enrollmentNoField.optional(),
    programmeId: objectIdSchema.optional(),
    batch: batchField.optional(),
    completedSemesters: completedSemestersField.optional(),
    cgpa: cgpaField.optional(),
    tenthPercent: percentField.optional(),
    twelfthPercent: percentField.optional(),
    activeBacklogs: backlogsField.optional(),
    clearedBacklogs: backlogsField.optional(),
    skills: skillsField.optional(),
    projects: projectsField.optional(),
    links: linksField.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field to update' });

// D53: the declaration time and session are set by the server, never read from the body.
const declarationSchema = z.strictObject({
  choice: z.enum(DECLARATION_CHOICES),
});

const listStudentsQuerySchema = paginationQuerySchema.extend({
  programmeId: objectIdSchema.optional(),
  departmentId: objectIdSchema.optional(),
  categoryId: objectIdSchema.optional(),
  batch: z.coerce.number().int().min(2000).max(2100).optional(),
  verified: activeQueryField.optional(),
  declaration: z.enum([...DECLARATION_CHOICES, 'none']).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

module.exports = {
  isHttpUrl,
  httpUrlField,
  nameField,
  enrollmentNoField,
  batchField,
  completedSemestersField,
  cgpaField,
  percentField,
  backlogsField,
  userIdParamsSchema,
  createProfileSchema,
  updateProfileSchema,
  declarationSchema,
  listStudentsQuerySchema,
};
