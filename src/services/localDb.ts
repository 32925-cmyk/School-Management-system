/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  User,
  Student,
  Teacher,
  SchoolClass,
  SchoolSection,
  Subject,
  AttendanceRecord,
  FeeVoucher,
  PaymentTransaction,
  Exam,
  StudentExamResult,
  Assignment,
  AssignmentSubmission,
  SchoolNotice,
  SchoolEvent,
  LibraryBook,
  BookLoan,
  TransportRoute,
  LeaveRequest,
  SupportTicket,
  AuditLogEntry,
  SystemSettings,
  NotificationItem,
} from '../types';
import {
  INITIAL_SETTINGS,
  INITIAL_TEACHERS,
  INITIAL_CLASSES,
  INITIAL_SUBJECTS,
  INITIAL_ROUTES,
  INITIAL_BOOKS,
  generateSeedStudents,
  generateSeedAttendance,
  generateSeedFeeVouchers,
  INITIAL_EXAMS,
  generateSeedExamResults,
  INITIAL_NOTICES,
  INITIAL_EVENTS,
  INITIAL_ASSIGNMENTS,
  INITIAL_SUBMISSIONS,
  INITIAL_LOANS,
  INITIAL_LEAVES,
  INITIAL_TICKETS,
  INITIAL_AUDIT_LOGS,
} from './seedData';
const STORAGE_KEY = 'AURELIAN_HEIGHTS_DB_V2';
const INITIAL_ADMIN_PASSWORD_HASH = 'e2241840b43c7f584d0547150f0281b12343228b1504545eeaed310feb7559e7';

export interface DatabaseSchema {
  version: string;
  settings: SystemSettings;
  users: User[];
  passwordHashes: Record<string, string>; // userId -> hash
  teachers: Teacher[];
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  attendance: AttendanceRecord[];
  vouchers: FeeVoucher[];
  transactions: PaymentTransaction[];
  exams: Exam[];
  results: StudentExamResult[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  notices: SchoolNotice[];
  events: SchoolEvent[];
  books: LibraryBook[];
  loans: BookLoan[];
  routes: TransportRoute[];
  leaves: LeaveRequest[];
  tickets: SupportTicket[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
}

// In-memory cache + persistent storage synchronizer
let dbInstance: DatabaseSchema | null = null;

export async function initializeDatabase(): Promise<DatabaseSchema> {
  const migrateAuthentication = async (database: DatabaseSchema): Promise<boolean> => {
    let changed = false;
    const admin = database.users.find((user) => user.id === 'admin-01');
    if (admin && !admin.username) {
      admin.username = 'saqib13';
      database.passwordHashes[admin.id] = INITIAL_ADMIN_PASSWORD_HASH;
      changed = true;
    }

    const legacyAdmin = database.users.find((user) => user.id === 'admin-02');
    if (legacyAdmin) {
      database.users = database.users.filter((user) => user.id !== legacyAdmin.id);
      delete database.passwordHashes[legacyAdmin.id];
      changed = true;
    }

    database.users.forEach((user) => {
      if (user.role === 'STUDENT' && !user.username && database.passwordHashes[user.id]) {
        delete database.passwordHashes[user.id];
        changed = true;
      }
    });

    return changed;
  };

  // 1. Attempt to hydrate from server-side database backend
  try {
    const res = await fetch('/api/db');
    if (res.ok) {
      const serverDb = await res.json();
      if (serverDb && serverDb.users && serverDb.users.length > 0) {
        dbInstance = serverDb;
        if (await migrateAuthentication(serverDb)) {
          saveDatabase(serverDb);
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serverDb));
        return serverDb;
      }
    }
  } catch (err) {
    // Non-fatal if offline or backend route not ready
  }

  // 2. Attempt to hydrate from local storage
  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing) {
    try {
      dbInstance = JSON.parse(existing);
      const hasSaqib = dbInstance?.users.some((u) => u.id === 'admin-01');
      if (hasSaqib) {
        if (await migrateAuthentication(dbInstance!)) {
          saveDatabase(dbInstance!);
        }
        return dbInstance!;
      }
    } catch (e) {
      console.error('Failed to parse existing DB from localStorage, re-seeding:', e);
    }
  }

  // Build clean seed database
  const students = generateSeedStudents();
  const attendance = generateSeedAttendance(students);
  const vouchers = generateSeedFeeVouchers(students);
  const results = generateSeedExamResults(students, INITIAL_EXAMS);

  // Primary Admin User (Saqib)
  const adminUser: User = {
    id: 'admin-01',
    username: 'saqib13',
    email: 'saqibsb13b@gmail.com',
    phone: '+92 348 2802484',
    role: 'ADMIN',
    fullName: 'Saqib (Administrator & Principal)',
    avatarUrl: '',
    mustChangePassword: false,
    isActive: true,
    createdAt: '2024-01-01T00:00:00Z',
    failedLoginAttempts: 0,
    lockedUntil: null,
  };

  const users: User[] = [adminUser, ...students];

  const passwordHashes: Record<string, string> = {};
  passwordHashes['admin-01'] = INITIAL_ADMIN_PASSWORD_HASH;

  const initialNotifications: NotificationItem[] = [
    {
      id: 'notif-01',
      userId: 'stu-001',
      title: 'Midterm Examination Schedule Released',
      message: 'Official exam schedule is now published. Check your datesheet and instructions.',
      type: 'INFO',
      link: '/student/results',
      isRead: false,
      createdAt: '2026-10-25T10:00:00Z',
    },
    {
      id: 'notif-02',
      userId: 'stu-001',
      title: 'October Fee Voucher Available',
      message: 'Monthly fee voucher for October is ready. Kindly pay before due date.',
      type: 'WARNING',
      link: '/student/fees',
      isRead: false,
      createdAt: '2026-10-02T08:00:00Z',
    },
  ];

  dbInstance = {
    version: '1.0.0',
    settings: INITIAL_SETTINGS,
    users,
    passwordHashes,
    teachers: INITIAL_TEACHERS,
    classes: INITIAL_CLASSES,
    subjects: INITIAL_SUBJECTS,
    students,
    attendance,
    vouchers,
    transactions: [],
    exams: INITIAL_EXAMS,
    results,
    assignments: INITIAL_ASSIGNMENTS,
    submissions: INITIAL_SUBMISSIONS,
    notices: INITIAL_NOTICES,
    events: INITIAL_EVENTS,
    books: INITIAL_BOOKS,
    loans: INITIAL_LOANS,
    routes: INITIAL_ROUTES,
    leaves: INITIAL_LEAVES,
    tickets: INITIAL_TICKETS,
    notifications: initialNotifications,
    auditLogs: INITIAL_AUDIT_LOGS,
  };

  saveDatabase(dbInstance);
  return dbInstance;
}

export function getDatabase(): DatabaseSchema {
  if (!dbInstance) {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) {
      dbInstance = JSON.parse(existing);
    } else {
      // Synchronous skeleton until async init finishes
      throw new Error('Database not initialized. Please call initializeDatabase() on app mount.');
    }
  }
  return dbInstance!;
}

export function saveDatabase(db: DatabaseSchema): void {
  dbInstance = db;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to save to localStorage:', err);
  }

  // Asynchronous background sync to server-side backend database
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(db),
    }).catch((e) => {
      // Background sync error ignored in pure offline situations
    });
  }
}

export async function resetDemoData(): Promise<DatabaseSchema> {
  localStorage.removeItem(STORAGE_KEY);
  dbInstance = null;
  try {
    await fetch('/api/db/reset', { method: 'POST' });
  } catch (e) {
    // ignore
  }
  return initializeDatabase();
}

export function addAuditLog(
  action: string,
  module: string,
  details: string,
  user?: { id: string; name: string; role: any }
): void {
  const db = getDatabase();
  const newLog: AuditLogEntry = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    userId: user?.id || 'sys',
    userName: user?.name || 'System Worker',
    userRole: user?.role || 'ADMIN',
    action,
    module,
    details,
    timestamp: new Date().toISOString(),
  };
  db.auditLogs.unshift(newLog);
  // Keep last 500 audit logs
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
  saveDatabase(db);
}
