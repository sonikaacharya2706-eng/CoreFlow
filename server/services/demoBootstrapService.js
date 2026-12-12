import User from '../models/User.js';

export const DEMO_JURY_ACCOUNTS = [
  {
    name: 'Sonika Acharya',
    email: 'sonikaacharya2706@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO1',
    clubs: ['Coding Club', 'Robotics Club'],
  },
  {
    name: 'Shreya Gouda',
    email: 'shreyagouda722@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO2',
    clubs: ['Coding Club', 'IEEE Student Chapter'],
  },
  {
    name: 'MGSSP Demo Presenter',
    email: 'mgssp3014@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO3',
    clubs: ['Innovation Cell'],
  },
  {
    name: 'Spoorthi J Gatty',
    email: 'spoorthijgatty2@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO4',
    clubs: ['Cultural Committee', 'Tech Club'],
  },
];

/**
 * Idempotently guarantees the 4 authorized Google demo jury accounts exist in MongoDB
 * with populated ISE/Section-A student profiles and Google OAuth enabled.
 */
export const ensureDemoAccountsSeeded = async () => {
  try {
    let createdCount = 0;
    for (const acc of DEMO_JURY_ACCOUNTS) {
      const normalizedEmail = acc.email.toLowerCase().trim();
      const existing = await User.findOne({ email: normalizedEmail });
      if (!existing) {
        await User.create({
          ...acc,
          email: normalizedEmail,
          authProvider: 'google',
          emailVerified: true,
          isActive: true,
        });
        createdCount += 1;
      }
    }
    if (createdCount > 0) {
      console.log(`[Bootstrap] Provisioned ${createdCount} authorized demo Gmail account(s).`);
    }
    return createdCount;
  } catch (err) {
    console.error('[Demo Accounts Bootstrap Error]:', err.message);
    return 0;
  }
};
