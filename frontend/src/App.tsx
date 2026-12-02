import { config } from './config/env';

export default function App() {
  return (
    <main className="app">
      <h1>Salon Booking</h1>
      <p>Frontend is running.</p>
      <p className="salon-context">Demo salon: {config.salonId}</p>
    </main>
  );
}
