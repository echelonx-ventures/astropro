import { appointmentsApi } from './api';
import { errorMessage } from './utils/format';
import { toast } from '@/components/ui/use-toast';

/** Gets a fresh personal link and opens it in a new tab. */
export async function openVideoRoom(appointmentId: string): Promise<void> {
  // Opened during the click itself: browsers block windows that open later.
  const tab = window.open('', '_blank');
  try {
    const { meetingUrl } = await appointmentsApi.getMeeting(appointmentId);
    if (!tab) {
      window.location.href = meetingUrl;
      return;
    }
    tab.opener = null;
    tab.location.href = meetingUrl;
  } catch (error) {
    tab?.close();
    toast({ title: 'The video room is not open', description: errorMessage(error), variant: 'destructive' });
  }
}
