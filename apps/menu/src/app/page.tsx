import Link from 'next/link';

export default function MenuLandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] shadow-lg shadow-[#C8232C]/30">
        <span className="text-lg font-bold text-white">A</span>
      </div>
      <h1 className="font-display text-3xl font-bold tracking-[0.14em] text-[#F5F2EB]">
        ARGENTO
      </h1>
      <p className="mt-1.5 text-xs tracking-[0.22em] text-[#C89B54] uppercase">
        Parrilla &amp; Restaurante · El fuego nos reúne
      </p>
      <p className="mt-4 text-sm text-[#9A989E]">
        Escaneá el código QR de tu mesa para explorar la carta digital, hacer tu
        pedido en vivo y pedir la cuenta desde tu celular.
      </p>
      <Link
        href="/m/argento-central-mesa-05"
        className="mt-7 w-full rounded-2xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#C8232C]/25 transition-opacity hover:opacity-95"
      >
        Entrar a Mesa 05 (Demo)
      </Link>
    </main>
  );
}
