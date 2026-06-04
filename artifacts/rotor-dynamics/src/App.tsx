import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import RotorDynamics from "@/pages/RotorDynamics";

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RotorDynamics />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
