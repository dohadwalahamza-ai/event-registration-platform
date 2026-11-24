import dns from 'node:dns/promises';
dns.setServers(['8.8.8.8', '1.1.1.1']);

import pg from 'pg';
const { Client } = pg;

const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Missing POSTGRES_URL or DATABASE_URL');
  process.exit(1);
}
const url = new URL(connectionString);
const host = url.hostname;

const fieldsToRestore = [
  {
    id: "f-name-form-mvqecm9w",
    form_id: "form-mvqecm9w",
    field_key: "full_name",
    label: "Full Name",
    field_type: "short_text",
    description: null,
    placeholder: "Enter your full name",
    required: true,
    default_value: null,
    options: null,
    validation_rules: null,
    conditional_rules: null,
    sort_order: 1,
    configuration: null
  },
  {
    id: "f-mwbp3uy8-bopj",
    form_id: "form-mvqecm9w",
    field_key: "phone_ups9",
    label: "Phone Number",
    field_type: "phone",
    description: null,
    placeholder: "+91 98765 43210",
    required: true,
    default_value: null,
    options: null,
    validation_rules: null,
    conditional_rules: null,
    sort_order: 2,
    configuration: null
  },
  {
    id: "f-mwboz513-n8ko",
    form_id: "form-mvqecm9w",
    field_key: "radio_nzz8",
    label: "How would you like to own the team?",
    field_type: "radio",
    description: null,
    placeholder: null,
    required: true,
    default_value: null,
    options: [
      { id: "opt-1", label: "Sole Ownership", value: "Sole Ownership" },
      { id: "opt-2", label: "Joint Ownership", value: "Joint Ownership" }
    ],
    validation_rules: null,
    conditional_rules: null,
    sort_order: 3,
    configuration: null
  },
  {
    id: "f-mwbp5w43-d00p",
    form_id: "form-mvqecm9w",
    field_key: "short_text_je6d",
    label: "Joint Ownership Name",
    field_type: "short_text",
    description: null,
    placeholder: "Enter your answer...",
    required: false,
    default_value: null,
    options: null,
    validation_rules: null,
    conditional_rules: {
      logic: "AND",
      rules: [
        {
          id: "033o3pl",
          value: "Joint Ownership",
          operator: "equals",
          sourceFieldKey: "radio_nzz8",
          destination_section_id: "submit"
        }
      ],
      action: "show"
    },
    sort_order: 4,
    configuration: null
  },
  {
    id: "f-consent-form-mvqecm9w",
    form_id: "form-mvqecm9w",
    field_key: "consent_checkbox_2dm6",
    label: "Note: Submission of this form does not guarantee team ownership. Final confirmation will be subject to the approval of the KCL organizing committee.* and Umoor Sehat",
    field_type: "consent_checkbox",
    description: null,
    placeholder: null,
    required: true,
    default_value: null,
    options: null,
    validation_rules: null,
    conditional_rules: null,
    sort_order: 5,
    configuration: null
  }
];

const submissionsToRestore = [
  {
    id: "sub-1795074554669-rumjh",
    form_id: "form-mvqecm9w",
    applicant_name: "Kutbuddin Penwala",
    submitted_at: "2026-11-19T07:49:14.669Z",
    submission_data: {
      full_name: "Kutbuddin Penwala",
      phone_ups9: "9819812164",
      radio_nzz8: "Joint Ownership",
      short_text_je6d: "Taher Penwala",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794380909432-2i2eq",
    form_id: "form-mvqecm9w",
    applicant_name: "Murtuza Kaizer Challawala",
    submitted_at: "2026-11-11T07:08:29.432+00:00",
    submission_data: {
      full_name: "Murtuza Kaizer Challawala",
      phone_ups9: "8976293442",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794394617148-axg8n",
    form_id: "form-mvqecm9w",
    applicant_name: "H",
    submitted_at: "2026-11-11T10:56:57.148+00:00",
    submission_data: {
      full_name: "H",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794413924465-13ei0",
    form_id: "form-mvqecm9w",
    applicant_name: "Aliasger Arsiwala ",
    submitted_at: "2026-11-11T16:18:44.467+00:00",
    submission_data: {
      full_name: "Aliasger Arsiwala ",
      phone_ups9: "9664396199",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794414232501-cx39a",
    form_id: "form-mvqecm9w",
    applicant_name: "Mustansir Sabuwala ",
    submitted_at: "2026-11-11T16:23:52.501+00:00",
    submission_data: {
      full_name: "Mustansir Sabuwala ",
      phone_ups9: "9545551114",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794251335515-us0vq",
    form_id: "form-mvqecm9w",
    applicant_name: "Moiz",
    submitted_at: "2026-11-09T19:08:55.515+00:00",
    submission_data: {
      full_name: "Moiz",
      phone_ups9: "9920389552",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794416271896-8wa8t",
    form_id: "form-mvqecm9w",
    applicant_name: "Haider H Tambawala",
    submitted_at: "2026-11-11T16:57:51.896+00:00",
    submission_data: {
      full_name: "Haider H Tambawala",
      phone_ups9: "7506696823",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794413096761-jebe8",
    form_id: "form-mvqecm9w",
    applicant_name: "Abbas Baramatiwala",
    submitted_at: "2026-11-11T16:04:56.762+00:00",
    submission_data: {
      full_name: "Abbas Baramatiwala",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794413073642-a6si6",
    form_id: "form-mvqecm9w",
    applicant_name: "HUSSAIN KAPADIA",
    submitted_at: "2026-11-11T16:04:33.646+00:00",
    submission_data: {
      full_name: "HUSSAIN KAPADIA",
      phone_ups9: "8898237252",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  },
  {
    id: "sub-1794394523960-2glzc",
    form_id: "form-mvqecm9w",
    applicant_name: "Hamza Dohadwala",
    submitted_at: "2026-11-11T10:55:23.96+00:00",
    submission_data: {
      full_name: "Hamza Dohadwala",
      phone_ups9: "9029892165",
      radio_nzz8: "Sole Ownership",
      consent_checkbox_2dm6: true
    }
  }
];

async function main() {
  const ips = await dns.resolve4(host);
  const client = new Client({
    host: ips[0],
    port: parseInt(url.port) || 5432,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    ssl: { rejectUnauthorized: false, servername: host }
  });

  await client.connect();
  console.log('Connected to Neon Postgres.');

  // 1. Ensure form exists and has correct updated timestamp
  await client.query(`
    UPDATE forms SET updated_at = NOW() WHERE id = 'form-mvqecm9w';
  `);
  console.log('✓ Form timestamp updated.');

  // 2. Restore Form Fields
  console.log('Restoring form fields...');
  for (const f of fieldsToRestore) {
    await client.query(`
      INSERT INTO form_fields (
        id, form_id, field_key, label, field_type, description,
        placeholder, required, default_value, options,
        validation_rules, conditional_rules, sort_order, configuration
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      ON CONFLICT (id) DO UPDATE SET
        label = EXCLUDED.label,
        field_type = EXCLUDED.field_type,
        placeholder = EXCLUDED.placeholder,
        required = EXCLUDED.required,
        options = EXCLUDED.options,
        conditional_rules = EXCLUDED.conditional_rules,
        sort_order = EXCLUDED.sort_order;
    `, [
      f.id,
      f.form_id,
      f.field_key,
      f.label,
      f.field_type,
      f.description,
      f.placeholder,
      f.required,
      f.default_value,
      f.options ? JSON.stringify(f.options) : null,
      f.validation_rules ? JSON.stringify(f.validation_rules) : null,
      f.conditional_rules ? JSON.stringify(f.conditional_rules) : null,
      f.sort_order,
      f.configuration ? JSON.stringify(f.configuration) : null
    ]);
    console.log(`  ✓ Field restored: ${f.label} (${f.field_key})`);
  }

  // 3. Restore Submissions
  console.log('Restoring historical submissions...');
  for (const s of submissionsToRestore) {
    await client.query(`
      INSERT INTO submissions (
        id, form_id, form_version, applicant_name, applicant_email,
        submission_data, submitted_at, status
      ) VALUES ($1, $2, 1, $3, $4, $5::jsonb, $6, 'confirmed')
      ON CONFLICT (id) DO UPDATE SET
        applicant_name = EXCLUDED.applicant_name,
        submission_data = EXCLUDED.submission_data,
        submitted_at = EXCLUDED.submitted_at,
        status = EXCLUDED.status;
    `, [s.id, s.form_id, s.applicant_name, null, JSON.stringify(s.submission_data), s.submitted_at]);
    console.log(`  ✓ Submission restored: ${s.applicant_name} (${s.id})`);
  }

  // Verification
  const fCount = await client.query('SELECT count(*) FROM form_fields WHERE form_id = $1', ['form-mvqecm9w']);
  const sCount = await client.query('SELECT count(*) FROM submissions WHERE form_id = $1', ['form-mvqecm9w']);
  console.log('\n========================================');
  console.log(`Total fields for form-mvqecm9w: ${fCount.rows[0].count}`);
  console.log(`Total submissions for form-mvqecm9w: ${sCount.rows[0].count}`);
  console.log('========================================');

  await client.end();
}

main().catch(err => {
  console.error('Error in restoration:', err);
  process.exit(1);
});
