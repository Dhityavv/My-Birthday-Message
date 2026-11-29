import { BirthdayExperience } from "@/components/BirthdayExperience";
import { ErrorBoundary } from "@/components/ErrorBoundary";

export default function HomePage() {
  return (
    <ErrorBoundary>
      <BirthdayExperience />
    </ErrorBoundary>
  );
}
