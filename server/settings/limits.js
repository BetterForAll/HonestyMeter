// Read at call time. An empty or unreadable value falls back to the default, never to "no limit".
function getNumber(name, defaultValue) {
  const value = process.env[name]?.trim();

  return /^\d+$/.test(value || "") ? Number(value) : defaultValue;
}

export function getLimits() {
  return {
    reportsPerPerson: getNumber("REPORTS_PER_PERSON_PER_DAY", 20),
    reportsPerConnection: getNumber("REPORTS_PER_CONNECTION_PER_DAY", 40),
    reportsTotal: getNumber("REPORTS_TOTAL_PER_DAY", 300),
    reportMaxCharacters: getNumber("REPORT_MAX_CHARACTERS", 100000),
    isSignInRequired: process.env.REPORT_SIGN_IN_REQUIRED?.trim() === "true",
    feedbackPerConnection: getNumber("FEEDBACK_PER_CONNECTION_PER_DAY", 20),
    feedbackMaxCharacters: getNumber("FEEDBACK_MAX_CHARACTERS", 5000),
  };
}
