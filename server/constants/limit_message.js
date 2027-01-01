const format = (number) => number.toLocaleString("en-US");

export const LIMIT_MESSAGE = {
  person: (limit) => `You have reached today's limit of ${format(limit)} reports per person.`,
  signedOut: (limit) =>
    `Today's limit of ${format(limit)} reports without signing in has been reached on your internet connection. If you sign in on the home page, you get your own count.`,
  connection: (limit) =>
    `Today's limit of ${format(limit)} reports from one internet connection has been reached.`,
  total: () => "HonestyMeter has made all the new reports it can make today.",
  feedback: (limit) =>
    `Thank you! Today's limit of ${format(limit)} feedback messages from one internet connection has been reached.`,
  signIn: "Please sign in on the home page to create a report.",
  noText: "Please paste a link or the text of an article.",
  textTooLong: (length, max) =>
    `This text is too long: it has ${format(length)} characters, and we can check up to ${format(max)}. Please paste a shorter part of it.`,
  linkTooLong: (length, max) =>
    `The article behind this link is too long: it has ${format(length)} characters, and we can check up to ${format(max)}. Please paste a part of it as text.`,
  linkUnreadable:
    "We could not read an article from this link. Please copy the text of the article and paste it here.",
  reportsUnavailable:
    "We cannot count today's reports right now, so no new report was started. Please try again in a few minutes.",
  reportFailed: "Something went wrong and the report could not be made. Please try again.",
  feedbackTooLong: (max) =>
    `Your feedback is too long. Please shorten it to ${format(max)} characters.`,
  feedbackUnavailable: "Your feedback could not be saved right now. Please try again in a few minutes.",
};
