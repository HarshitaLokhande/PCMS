function formatZodIssues(issues, prefix = '') {
  return issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter(Boolean).join('.'),
    message: issue.message,
  }));
}

module.exports = { formatZodIssues };
