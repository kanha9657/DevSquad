export const isReady = (task, all) => task.dependsOn.every((d) =>
  all.some((t) => String(t._id) === String(d) && t.status === 'Completed'));

// Loop: the task returns to a department that already passed it on, with no progress since.
export const isHandoffLoop = (task, toDepartment) => task.transfers.some((t) =>
  String(t.from) === String(toDepartment) && t.progressCount === task.progress.length);
