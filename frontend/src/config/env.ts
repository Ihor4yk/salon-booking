const DEMO_SALON_ID = '10000000-0000-4000-8000-000000000001';

export const config = {
  salonId: import.meta.env.VITE_SALON_ID || DEMO_SALON_ID,
} as const;
