import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/use-toast';
import { errorMessage } from '@/lib/utils/format';

/** Runs a change on the server, says how it went, and reloads what is on screen. */
export function useAction<Args, Result>(
  action: (args: Args) => Promise<Result>,
  options: { success?: string | ((result: Result) => string); onSuccess?: (result: Result) => void } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      const { success, onSuccess } = options;
      if (success) toast({ title: typeof success === 'function' ? success(result) : success });
      onSuccess?.(result);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast({ title: 'That did not work', description: errorMessage(error), variant: 'destructive' }),
  });
}
