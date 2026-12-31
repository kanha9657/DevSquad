/**
 * EXTENSION 07 / HACKFUSION 4.0 — Automated DEMO CHECK Script
 *
 * Uses a simulated clock to verify:
 *   1. Dispute a resolved complaint -> reopens SAME ticketId, escalates L1 (Duty Officer) -> L2 (Supervisor)
 *   2. Advance simulated clock past Supervisor's deadline -> escalates L2 -> L3 (Senior Officer / Admin)
 *   3. Re-run SLA check at the SAME clock time -> idempotency proof (processed strictly once)
 *   4. Advance simulated clock past Senior Officer (Admin) deadline -> flags requiresHumanIntervention = true
 *   5. Prints complete chronological timeline under ONE ticket ID
 *
 * Usage (from backend/):
 *   node scripts/demo_extension07.js
 *   node scripts/demo_extension07.js --cleanup
 */

import dns from 'node:dns';
import mongoose from 'mongoose';
import { connectDB } from '../config/database.js';
import User from '../models/user.model.js';
import Complaint from '../models/complaint.model.js';
import Notification from '../models/notification.model.js';
import {
  getNow,
  setSimulatedTime,
  advanceSimulatedTime,
  resetSimulatedTime,
} from '../utils/simClock.js';
import {
  disputeAndReopen,
  runSlaDeadlineEscalation,
  getComplaintTimeline,
} from '../services/escalation.service.js';

dns.setServers(['8.8.8.8', '8.8.4.4']);

const CLEANUP = process.argv.includes('--cleanup');

const printHeader = (title) => {
  console.log('\n' + '='.repeat(68));
  console.log(title);
  console.log('='.repeat(68));
};

const main = async () => {
  await connectDB();

  // Reuse existing users if present, or fall back cleanly for demo
  const citizen = await User.findOne({ role: 'citizen' }).lean();
  const dutyOfficer =
    (await User.findOne({ role: 'officer', officerLevel: { $ne: 'supervisor' } }).lean()) ||
    (await User.findOne({ role: 'officer' }).lean());
  const admin = await User.findOne({ role: 'admin' }).lean();

  if (!citizen || !dutyOfficer || !admin) {
    throw new Error(
      'Demo requires at least 1 citizen, 1 officer, and 1 admin user in MongoDB.'
    );
  }

  // Start simulated clock at a crisp base time
  const baseTime = setSimulatedTime('2026-12-30T10:00:00.000Z');
  const initialDeadline = new Date(baseTime.getTime() + 48 * 60 * 60 * 1000);
  const ticketId = `SGS-2026-DEMO${Math.floor(1000 + Math.random() * 9000)}`;

  printHeader(`DEMO START | Ticket: ${ticketId} | Clock: ${baseTime.toISOString()}`);

  const complaint = await Complaint.create({
    ticketId,
    citizenId: citizen._id,
    departmentId: dutyOfficer.departmentId || null,
    description: 'Water pipeline leakage near main road causing severe waterlogging.',
    images: ['demo-evidence-leak.jpg'],
    workImage: 'demo-repair-claimed.jpg',
    location: { latitude: 19.1383, longitude: 77.321, address: 'Vishnupuri, Nanded' },
    assignedOfficer: dutyOfficer._id,
    priority: 'Medium',
    status: 'Resolved',
    escalationLevel: 1,
    escalationRoleLabel: 'Duty Officer',
    deadline: initialDeadline,
    deadlineHistory: [
      {
        level: 1,
        ownerId: dutyOfficer._id,
        ownerLabel: 'Duty Officer',
        deadline: initialDeadline,
        reason: 'Initial SLA deadline',
        setAt: baseTime,
        status: 'met',
      },
    ],
  });

  console.log(`Created resolved case ${ticketId} | Owner: Duty Officer | Priority: ${complaint.priority} | Deadline: ${initialDeadline.toISOString()}`);

  // STEP 1: Citizen disputes the resolution (2 hours later)
  advanceSimulatedTime({ hours: 2 });
  printHeader(`STEP 1: CITIZEN DISPUTE | Clock: ${getNow().toISOString()}`);
  const step1 = await disputeAndReopen({
    complaintId: complaint._id,
    citizenId: citizen._id,
    reason: 'Leakage started again within hours; repair is incomplete.',
    now: getNow(),
  });
  console.log(`Escalated: ${step1.escalated} | L${step1.fromLevel} -> L${step1.toLevel} (${step1.complaint.escalationRoleLabel})`);
  console.log(`Status: ${step1.complaint.status} | Priority: ${step1.priorityBefore} -> ${step1.priorityAfter}`);
  console.log(`Next Deadline: ${step1.nextDeadline?.toISOString()}`);
  console.log(`Handoff Brief (${step1.handoffMode}):\n${step1.handoffBrief}`);

  // STEP 2: Advance simulated clock past Supervisor's 24h deadline
  advanceSimulatedTime({ hours: 25 });
  printHeader(`STEP 2: SUPERVISOR SLA MISSED | Clock: ${getNow().toISOString()}`);
  const step2 = await runSlaDeadlineEscalation({ now: getNow() });
  const r2 = step2.results.find((r) => r.ticketId === ticketId);
  console.log(`Overdue scanned: ${step2.overdueCount} | Escalated: ${step2.escalatedCount}`);
  if (r2?.escalated) {
    console.log(`L${r2.fromLevel} -> L${r2.toLevel} (${r2.complaint.escalationRoleLabel}) | Priority: ${r2.priorityBefore} -> ${r2.priorityAfter}`);
    console.log(`Next Deadline: ${r2.nextDeadline?.toISOString()}`);
    console.log(`Handoff Brief (${r2.handoffMode}):\n${r2.handoffBrief}`);
  }

  // STEP 3: Re-run SLA check at SAME simulated time -> Idempotency check
  printHeader(`STEP 3: IDEMPOTENCY CHECK (Re-run at SAME clock) | Clock: ${getNow().toISOString()}`);
  const step3 = await runSlaDeadlineEscalation({ now: getNow() });
  console.log(`Escalated on duplicate run: ${step3.escalatedCount} (expected: 0)`);

  // STEP 4: Advance simulated clock past Senior Officer (Admin) 12h deadline
  advanceSimulatedTime({ hours: 13 });
  printHeader(`STEP 4: SENIOR OFFICER (ADMIN) SLA MISSED -> HUMAN INTERVENTION | Clock: ${getNow().toISOString()}`);
  const step4 = await runSlaDeadlineEscalation({ now: getNow() });
  const r4 = step4.results.find((r) => r.ticketId === ticketId);
  console.log(`Human Intervention Flagged: ${Boolean(r4?.humanIntervention)} | Reason: ${r4?.complaint?.humanInterventionReason}`);

  // STEP 5: Complete timeline under ONE ticket ID
  printHeader(`STEP 5: COMPLETE TIMELINE UNDER ONE ID (${ticketId})`);
  const timeline = await getComplaintTimeline(complaint._id);
  console.log(JSON.stringify(timeline, null, 2));

  // Optional cleanup of synthetic demo records
  if (CLEANUP) {
    await Notification.deleteMany({ complaintId: complaint._id });
    await Complaint.deleteOne({ _id: complaint._id });
    // Note: AuditLog is intentionally append-only in this repo.
    console.log(`\nCleaned up demo complaint ${ticketId} (AuditLog kept append-only).`);
  }

  resetSimulatedTime();
  await mongoose.connection.close();
};

main().catch(async (err) => {
  console.error('DEMO FAILED:', err);
  resetSimulatedTime();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  process.exit(1);
});
