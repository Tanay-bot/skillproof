/**
 * The prompt both sides of the A/B test receive. Only the installed skill
 * differs between the two sides, so the prompt is identical.
 */
import type { Task } from '../core/types.js';

export function buildTaskPrompt(task: Task): string {
  if (typeof task.prompt === 'string' && task.prompt.trim().length > 0) {
    return task.prompt.trim();
  }
  const lines: string[] = [
    'Complete this task in the current directory.',
    '',
    `Task: ${task.title}`,
    `Goal: ${task.goal}`,
    '',
    'Rules:',
    '- Work only inside the current directory.',
    '- Do not read or change .skillproof-tests or any test script outside your own files.',
    '- Do not ask questions. Finish the task with the files in place.',
  ];
  if (task.category === 'review') {
    lines.push('- Write your findings to review.json in the format described in the goal.');
  }
  if (task.category === 'git') {
    lines.push('- Leave the repository in the state the goal describes. Do not use network access.');
  }
  return lines.join('\n');
}
