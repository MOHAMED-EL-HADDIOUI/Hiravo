import { Injectable } from '@nestjs/common';

export interface IcsEventOptions {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  startTime: Date;
  endTime: Date;
  organizerName?: string;
  organizerEmail?: string;
  attendees?: Array<{ name: string; email: string }>;
  status?: string;
}

@Injectable()
export class IcsService {
  /**
   * Generates a standards-compliant RFC 5545 iCalendar (.ics) string.
   */
  generateIcs(event: IcsEventOptions): string {
    const formatUtc = (date: Date): string => {
      return date
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '');
    };

    const now = formatUtc(new Date());
    const dtStart = formatUtc(event.startTime);
    const dtEnd = formatUtc(event.endTime);

    const escapeText = (str: string) => {
      return str
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n');
    };

    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Hiravo//ATS Interview Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:REQUEST',
      'BEGIN:VEVENT',
      `UID:${event.uid}@hiravo.com`,
      `DTSTAMP:${now}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeText(event.title)}`,
    ];

    if (event.description) {
      lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    }

    if (event.location) {
      lines.push(`LOCATION:${escapeText(event.location)}`);
    }

    if (event.organizerEmail) {
      const orgName = event.organizerName ? `CN=${escapeText(event.organizerName)}:` : '';
      lines.push(`ORGANIZER;${orgName}mailto:${event.organizerEmail}`);
    }

    if (event.attendees && event.attendees.length > 0) {
      for (const att of event.attendees) {
        lines.push(`ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;CN=${escapeText(att.name)}:mailto:${att.email}`);
      }
    }

    const icsStatus = event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED';
    lines.push(`STATUS:${icsStatus}`);
    lines.push('END:VEVENT');
    lines.push('END:VCALENDAR');

    return lines.join('\r\n') + '\r\n';
  }
}
