// Add only after the owner has approved the text and redacted photo.
// Consent evidence stays with Kiwi. Never include contact details or raw files here.
export const stories = [];

export function verifyStory(story) {
  if (story.approved !== true || story.redacted !== true)
    throw Error('Story requires approval and a redacted photo');
  const filled = value => typeof value === 'string' && value.trim().length > 0;
  if (!/^[a-z][a-z0-9-]+$/.test(story.id || '') ||
      !/^\/assets\/site\/stories\/[a-z0-9-]+\.webp$/.test(story.photo || '') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(story.date || '') ||
      new Date(story.date).toISOString().slice(0,10) !== story.date ||
      ![story.name, story.city, story.device, story.trade].every(filled))
    throw Error('Missing story details');
  for (const locale of ['fr','ar','en']) {
    const copy = story[locale];
    if (!copy || ![copy.role, copy.before, copy.task, copy.alt].every(filled))
      throw Error('Incomplete story in ' + locale);
  }
}
