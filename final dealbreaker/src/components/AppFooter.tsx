export function AppFooter() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-white">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-5 text-xs text-[#64748B] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p className="font-medium text-[#172B4D]">Dealbreaker Commercial Credit Simulator</p>
        <p>
          Educational simulation only. All borrowers, financial figures, and scenarios are fictional;
          Dealbreaker does not provide professional lending advice or credit ratings.
        </p>
      </div>
    </footer>
  );
}
