import { shiftAssignmentSchema, workScheduleSchema } from '@hrms/shared';

describe('company shifts', () => {
  const morning = { name: 'Morning', startTime: '09:00', endTime: '17:00', breakMinutes: 60, workingDays: [1, 2, 3, 4, 5] };

  it('are active unless marked inactive', () => {
    expect(workScheduleSchema.parse(morning).isActive).toBe(true);
    expect(workScheduleSchema.parse({ ...morning, isActive: false }).isActive).toBe(false);
  });

  it('the default shift must be active', () => {
    expect(workScheduleSchema.safeParse({ ...morning, isDefault: true, isActive: false }).success).toBe(false);
    expect(workScheduleSchema.safeParse({ ...morning, isDefault: true, isActive: true }).success).toBe(true);
  });
});

describe('shift assignment', () => {
  it('requires a shift', () => {
    for (const body of [{}, { workScheduleId: '' }, { workScheduleId: null }, { workScheduleId: 'morning' }]) {
      const r = shiftAssignmentSchema.safeParse(body);
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0]?.message).toBe('Select a shift');
    }
    expect(shiftAssignmentSchema.safeParse({ workScheduleId: '11111111-1111-4111-8111-111111111111' }).success).toBe(true);
  });
});
