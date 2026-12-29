import {
  createManualBookingSchema,
  createRecurringSeriesSchema,
  createVenueSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '@canchi/shared';
import { describe, expect, it } from 'vitest';

describe('Strict shared form validation (name, phone, email/Gmail)', () => {
  it('rejects digits and invalid symbols in person names while allowing Unicode letters', () => {
    expect(
      registerSchema.safeParse({
        email: 'jonatan.vargas@gmail.com',
        password: 'Password1',
        fullName: 'Jonatan Ezequiel O’Connor-Díaz',
      }).success,
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        email: 'jonatan.vargas@gmail.com',
        password: 'Password1',
        fullName: "María José O'Connor",
      }).success,
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        email: 'jonatan.vargas@gmail.com',
        password: 'Password1',
        fullName: 'Juan 123',
      }).success,
    ).toBe(false);

    expect(updateProfileSchema.safeParse({ fullName: 'Pedro99' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ fullName: 'Ana_Maria' }).success).toBe(false);
  });

  it('rejects letters in phone numbers across auth, onboarding, manual booking, and recurring series schemas', () => {
    expect(updateProfileSchema.safeParse({ phone: '+54 9 11 5555-1234' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ phone: '115555abc' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: '12345' }).success).toBe(false);

    expect(
      registerSchema.safeParse({
        email: 'test@gmail.com',
        password: 'Password1',
        fullName: 'Test User',
        phone: 'tel-abc',
      }).success,
    ).toBe(false);

    expect(
      createVenueSchema.safeParse({
        organizationId: '11111111-1111-4111-8111-111111111111',
        name: 'Club Palermo',
        province: 'CABA',
        city: 'Buenos Aires',
        address: 'Honduras 4850',
        whatsappPhone: '+54911abc5555',
        latitude: -34.58,
        longitude: -58.42,
      }).success,
    ).toBe(false);

    expect(
      createManualBookingSchema.safeParse({
        courtId: '11111111-1111-4111-8111-111111111111',
        startsAt: '2027-01-10T18:00:00-03:00',
        source: 'WALK_IN',
        guestName: 'Martín',
        guestPhone: '11abc5555',
      }).success,
    ).toBe(false);

    expect(
      createRecurringSeriesSchema.safeParse({
        courtId: '11111111-1111-4111-8111-111111111111',
        startDate: '2027-01-10',
        startTime: '19:00',
        weeksCount: 4,
        guestName: 'Grupo Martes 20hs',
        guestPhone: 'sin-numero',
      }).success,
    ).toBe(false);
  });

  it('enforces strict email and Gmail local-part rules while rejecting common Gmail domain typos', () => {
    expect(
      loginSchema.safeParse({ email: 'usuario.uno+canchi@gmail.com', password: 'x' }).success,
    ).toBe(true);
    expect(loginSchema.safeParse({ email: 'usuario@gamil.com', password: 'x' }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: 'usuario@gmail.con', password: 'x' }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: 'user_name@gmail.com', password: 'x' }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: 'user-name@gmail.com', password: 'x' }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: 'user..name@gmail.com', password: 'x' }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: 'user@empresa.com.ar', password: 'x' }).success).toBe(
      true,
    );
  });
});
