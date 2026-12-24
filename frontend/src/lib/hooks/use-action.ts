import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/use-toast';
import { errorMessage } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

/** Runs a change on the server, says how it went, and reloads what is on screen. */
export function useAction<Args, Result>(
  action: (args: Args) => Promise<Result>,
  options: { success?: string | ((result: Result) => string); onSuccess?: (result: Result) => void } = {},
) {
  const queryClient = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      const { success, onSuccess } = options;
      if (success) toast({ title: typeof success === 'function' ? success(result) : success });
      onSuccess?.(result);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast({ title: t('That did not work'), description: t.message(errorMessage(error)), variant: 'destructive' }),
  });
}
