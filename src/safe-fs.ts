import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * Reading Launch Doctor's own files (.launchdoctorignore, the baseline, and the config file planned for R7) from a
 * project that may be hostile.
 *
 * Only a regular file is read. A symlink (which could point outside the project, or at /dev/zero), a FIFO (opening
 * one blocks until someone writes to it), a device or a folder counts as no file at all. The file is checked
 * before it is opened, opened without following links or blocking where the OS supports that, and checked again
 * once open, so swapping it in between doesn't help.
 */
export function readRegularFile(path: string, maxBytes: number): string | null {
  let before: ReturnType<typeof lstatSync>;
  try {
    before = lstatSync(path);
  } catch {
    return null;
  }
  if (!before.isFile() || before.size > maxBytes) return null;
  let fd: number;
  try {
    // O_NOFOLLOW and O_NONBLOCK don't exist on Windows (they are undefined there, so they add nothing).
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch {
    return null;
  }
  try {
    const after = fstatSync(fd);
    if (!after.isFile() || after.size > maxBytes || after.ino !== before.ino || after.dev !== before.dev) return null;
    return readFileSync(fd, 'utf8');
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Write `content` to `path`, which must be a regular file or not exist yet. A symlink planted in a project (say,
 * LAUNCH_FIXES.md pointing at ~/.bashrc) would otherwise make a scan overwrite a file outside it, so a link, FIFO,
 * device or folder there is refused with an error instead. Where the OS supports it, the file is also opened
 * without following links or blocking.
 */
export function writeRegularFile(path: string, content: string): void {
  const kind = entryKind(path);
  if (kind !== 'file' && kind !== 'missing') {
    throw new Error('it is a link or a special file, not a regular file, so it was not overwritten');
  }
  const flags =
    constants.O_WRONLY |
    constants.O_CREAT |
    constants.O_TRUNC |
    (constants.O_NOFOLLOW ?? 0) |
    (constants.O_NONBLOCK ?? 0);
  const fd = openSync(path, flags, 0o666);
  try {
    if (!fstatSync(fd).isFile()) throw new Error('it is not a regular file, so it was not overwritten');
    writeFileSync(fd, content);
  } finally {
    closeSync(fd);
  }
}

/** What kind of entry `path` is, without following a link or opening it. */
export function entryKind(path: string): 'file' | 'dir' | 'other' | 'missing' {
  try {
    const st = lstatSync(path);
    return st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'other';
  } catch {
    return 'missing';
  }
}
