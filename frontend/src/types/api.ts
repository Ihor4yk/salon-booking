export interface Master {
  id: string;
  name: string;
}

export type AppointmentStatus = 'booked' | 'done' | 'cancelled';

export interface Appointment {
  id: string;
  salonId: string;
  masterId: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
  status: AppointmentStatus;
  createdAt: string;
}

export interface CreateAppointmentInput {
  masterId: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
}
