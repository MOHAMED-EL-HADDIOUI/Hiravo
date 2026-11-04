'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

interface ScreeningQuestion {
  id: string;
  questionText: string;
  questionType: string;
  options?: string[];
  isRequired: boolean;
  displayOrder: number;
}

interface JobDetail {
  id: string;
  title: string;
  slug: string;
  department?: { id: string; name: string } | null;
  location?: { id: string; name: string; city: string; country: string; isRemote: boolean } | null;
  employmentType: string;
  remotePolicy: string;
  experienceLevel: string;
  salary?: { currency: string; min: string; max: string } | null;
  descriptionHtml: string;
  requirementsHtml?: string;
  screeningQuestions: ScreeningQuestion[];
}

export default function JobDetailPage() {
  const params = useParams();
  const slug = params.slug as string;
  const jobSlug = params.jobSlug as string;

  const [job, setJob] = useState<JobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [screeningAnswers, setScreeningAnswers] = useState<Record<string, any>>({});
  const [gdprConsent, setGdprConsent] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeAttachmentId, setResumeAttachmentId] = useState<string | null>(null);
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  useEffect(() => {
    async function loadJob() {
      try {
        const res = await fetch(`${apiUrl}/api/v1/public/${slug}/jobs/${jobSlug}`);
        if (!res.ok) throw new Error('Job not found');
        const data = await res.json();
        setJob(data);
      } catch (err: any) {
        setErrorMsg(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadJob();
  }, [slug, jobSlug, apiUrl]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingResume(true);
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        const res = await fetch(`${apiUrl}/api/v1/attachments/upload-resume`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-tenant-id': slug },
          body: JSON.stringify({
            tenantId: slug,
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
            contentBase64: base64,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || data.message || 'Resume upload failed');
        }

        setResumeAttachmentId(data.id);
        setResumeFileName(file.name);
      } catch (err: any) {
        setErrorMsg(err.message);
      } finally {
        setUploadingResume(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resumeAttachmentId) {
      setErrorMsg('Please upload your resume to submit your application.');
      return;
    }
    if (!gdprConsent) {
      setErrorMsg('You must agree to the data processing consent to proceed.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`${apiUrl}/api/v1/public/${slug}/jobs/${jobSlug}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          phone: phone || undefined,
          location: location || undefined,
          linkedinUrl: linkedinUrl || undefined,
          resumeAttachmentId,
          screeningAnswers,
          consent: {
            consentType: 'data_processing',
            isGranted: true,
            consentVersion: 'v1.0',
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || 'Submission failed');
      }

      setSubmittedAppId(data.applicationId);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div style={{ padding: '4rem', textAlign: 'center' }}>Loading role details...</div>;
  }

  if (!job) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center' }}>
        <h2>Role not found or no longer active</h2>
        <Link href={`/${slug}`}>← Return to Careers Board</Link>
      </div>
    );
  }

  if (submittedAppId) {
    return (
      <div style={{ maxWidth: '640px', margin: '4rem auto', padding: '2rem', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
        <div style={{ width: '48px', height: '48px', backgroundColor: '#dcfce7', color: '#15803d', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto', fontSize: '1.5rem' }}>
          ✓
        </div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a' }}>Application Submitted!</h2>
        <p style={{ color: '#64748b', marginTop: '0.5rem' }}>
          Thank you for applying for the <strong>{job.title}</strong> role. Our recruitment team has received your application and will review your profile shortly.
        </p>
        <div style={{ marginTop: '1.5rem', padding: '1rem', backgroundColor: '#f8fafc', borderRadius: '8px', fontSize: '0.875rem', color: '#475569' }}>
          Application Reference: <code>{submittedAppId}</code>
        </div>
        <div style={{ marginTop: '2rem' }}>
          <Link href={`/${slug}`} style={{ color: '#2563eb', textDecoration: 'none', fontWeight: '500' }}>
            ← View other openings
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc', fontFamily: 'system-ui, -apple-system, sans-serif', paddingBottom: '4rem' }}>
      <header style={{ backgroundColor: '#ffffff', borderBottom: '1px solid #e2e8f0', padding: '1.5rem 1rem' }}>
        <div style={{ maxWidth: '900px', margin: '0 auto' }}>
          <Link href={`/${slug}`} style={{ color: '#2563eb', textDecoration: 'none', fontSize: '0.875rem' }}>
            ← Back to all openings
          </Link>
          <h1 style={{ fontSize: '2rem', fontWeight: '700', color: '#0f172a', marginTop: '0.5rem' }}>
            {job.title}
          </h1>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
            {job.department && (
              <span style={{ fontSize: '0.875rem', color: '#475569', fontWeight: '500' }}>
                📁 {job.department.name}
              </span>
            )}
            <span style={{ fontSize: '0.875rem', color: '#475569', fontWeight: '500' }}>
              📍 {job.location?.isRemote ? 'Remote' : `${job.location?.city || ''}, ${job.location?.country || ''}`}
            </span>
            <span style={{ fontSize: '0.875rem', color: '#475569', fontWeight: '500' }}>
              ⏱ {job.employmentType.replace('_', ' ')}
            </span>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '900px', margin: '2rem auto', padding: '0 1rem' }}>
        {/* Job Description */}
        <div style={{ backgroundColor: '#ffffff', padding: '2rem', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: '600', color: '#0f172a', marginBottom: '1rem' }}>About the Role</h2>
          <div dangerouslySetInnerHTML={{ __html: job.descriptionHtml }} />
          {job.requirementsHtml && (
            <div style={{ marginTop: '1.5rem' }}>
              <h3 style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a' }}>Requirements</h3>
              <div dangerouslySetInnerHTML={{ __html: job.requirementsHtml }} />
            </div>
          )}
        </div>

        {/* Application Form */}
        <div style={{ backgroundColor: '#ffffff', padding: '2rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: '600', color: '#0f172a', marginBottom: '0.25rem' }}>
            Apply for this position
          </h2>
          <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
            Submit your information below. We respect your data privacy under GDPR.
          </p>

          {errorMsg && (
            <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '8px', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>First Name *</label>
                <input required type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>Last Name *</label>
                <input required type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>Email Address *</label>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>Phone Number</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>LinkedIn Profile URL</label>
              <input type="url" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/username" style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            </div>

            {/* Resume File Upload */}
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>Resume / CV (PDF or DOCX, max 10MB) *</label>
              <input required type="file" accept=".pdf,.docx,.doc" onChange={handleFileUpload} disabled={uploadingResume} style={{ display: 'block', marginTop: '0.25rem' }} />
              {uploadingResume && <span style={{ fontSize: '0.875rem', color: '#2563eb' }}>Scanning and uploading file...</span>}
              {resumeFileName && <span style={{ fontSize: '0.875rem', color: '#16a34a' }}>✓ Uploaded: {resumeFileName}</span>}
            </div>

            {/* Dynamic Screening Questions */}
            {job.screeningQuestions && job.screeningQuestions.length > 0 && (
              <div style={{ marginTop: '1rem', borderTop: '1px solid #e2e8f0', paddingTop: '1.25rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#0f172a', marginBottom: '1rem' }}>Screening Questions</h3>
                {job.screeningQuestions.map((q) => (
                  <div key={q.id} style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#334155', marginBottom: '0.25rem' }}>
                      {q.questionText} {q.isRequired && '*'}
                    </label>
                    {q.questionType === 'numeric' ? (
                      <input
                        required={q.isRequired}
                        type="number"
                        onChange={(e) => setScreeningAnswers({ ...screeningAnswers, [q.id]: Number(e.target.value) })}
                        style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                      />
                    ) : q.questionType === 'yes_no' ? (
                      <select
                        required={q.isRequired}
                        onChange={(e) => setScreeningAnswers({ ...screeningAnswers, [q.id]: e.target.value })}
                        style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                      >
                        <option value="">Select an option</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    ) : (
                      <input
                        required={q.isRequired}
                        type="text"
                        onChange={(e) => setScreeningAnswers({ ...screeningAnswers, [q.id]: e.target.value })}
                        style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* GDPR Consent */}
            <div style={{ marginTop: '0.5rem', padding: '1rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                <input
                  required
                  type="checkbox"
                  checked={gdprConsent}
                  onChange={(e) => setGdprConsent(e.target.checked)}
                  style={{ marginTop: '0.25rem' }}
                />
                <span style={{ fontSize: '0.8125rem', color: '#475569' }}>
                  I consent to the collection and processing of my personal data for the purpose of candidate evaluation by {slug}. I understand that my data will be retained in accordance with applicable data privacy regulations (GDPR).
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting || uploadingResume}
              style={{
                marginTop: '1rem',
                padding: '0.75rem 1.5rem',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                fontWeight: '600',
                fontSize: '1rem',
                cursor: 'pointer',
              }}
            >
              {submitting ? 'Submitting Application...' : 'Submit Application'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
