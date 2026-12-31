# Cyber Essentials readiness questionnaire

Status: draft for owner review. Loaded into the supplier security pack locally, not deployed. Checked 31 December 2026 against [Requirements for IT Infrastructure v3.3](https://www.ncsc.gov.uk/sites/default/files/2026-11/Cyber-Essentials-Requirements-for-IT-Infrastructure-v3-3.pdf), in force from 27 April 2026.

These are SatyaDigi's own plain-English questions. They are not the official assessment questions, and completing them is not certification.

**Answer each:** Yes / Partly / No / Not sure / Not applicable. Note the proof and where it is kept. "Yes" without proof counts as a gap. Never enter passwords or keys.

## A. About the business and scope
| # | Question | What is needed | Proof |
|---|---|---|---|
| A1 | Have you decided the scope: the whole organisation, or a justified part of it? | A partial scope must be clearly separated and justified, and agreed with the certification body | Scope note |
| A2 | Have you listed all laptops, desktops, phones, tablets, servers, routers and firewalls used for work? | End-user devices cannot be left out | Device list with operating system versions |
| A3 | Have you listed every cloud service holding business data (for example Microsoft 365, Google Workspace, accounts, CRM)? | Cloud services cannot be left out | Service list |
| A4 | Have you listed all personal devices used for work data, or confirmed there are none? | Those devices are in scope. Use only for calls, texts or MFA codes is not | Device list |
| A5 | Have you recorded who works from home or away, and who supplied their router? | A router you supplied is in scope. Otherwise the device's own firewall must do the job | List |
| A6 | Have you listed the accounts that suppliers or an IT provider use, or confirmed there are none? | Those accounts are in scope | Account list, contract |

## B. Firewalls
| # | Question | What is needed | Proof |
|---|---|---|---|
| B1 | Is every device in scope protected by a firewall? | Boundary firewall or the device's software firewall | Settings screenshot |
| B2 | Is the software firewall on for devices used on public or untrusted networks? | On | Screenshot |
| B3 | Have default administrator passwords on routers and firewalls been changed, or remote administration turned off? | Strong, unique password or no remote access | Setup record |
| B4 | Is the firewall's admin page closed to the internet? | If open: a documented business need, plus MFA or a small IP allow list with a properly managed password | Screenshot, approval |
| B5 | Are unexpected incoming connections blocked by default? | Yes | Screenshot |
| B6 | Is each inbound rule approved, documented with its reason, and removed when no longer needed? | Yes | Rule log |

## C. Secure configuration
| # | Question | What is needed | Proof |
|---|---|---|---|
| C1 | Have unused accounts, including guest and spare admin accounts, been removed or disabled? | Yes | Account list |
| C2 | Have default or guessable passwords been changed? | Yes | Setup record |
| C3 | Have unnecessary apps, tools and services been removed or disabled? | Yes | Software list |
| C4 | Is automatic running of downloaded or removable-media files turned off? | No file runs without the user allowing it | Screenshot |
| C5 | Must users sign in before reaching business data or services? | Always | Screenshot |
| C6 | Does every device unlock only with a biometric, password or PIN? | At least 6 characters if used only to unlock | Screenshot, policy |
| C7 | Are repeated unlock guesses limited? | No more than 10 guesses in 5 minutes, or lock after no more than 10 failures. If it cannot be set, the maker's default | Screenshot |

## D. Security updates
| # | Question | What is needed | Proof |
|---|---|---|---|
| D1 | Is all software, including operating systems, extensions and router firmware, licensed and still supported? | Yes | Inventory with support end dates |
| D2 | Is unsupported software removed, or isolated from all internet traffic? | Removed or in a separated part outside scope | Record |
| D3 | Are automatic updates on wherever possible? | Yes | Screenshot |
| D4 | Are important fixes installed within 14 days of release? | Vendor "critical" or "high risk", CVSS v3 score 7 or above, or severity not stated | Update report with dates |

## E. User access
| # | Question | What is needed | Proof |
|---|---|---|---|
| E1 | Is there a process to request and approve new accounts? | Yes | Approval record |
| E2 | Does each person have their own sign-in? | Unique credentials | Account list |
| E3 | Are accounts removed or disabled when people leave or stop using them? | Yes | Leaver checklist |
| E4 | Is MFA on for every cloud service? | Always for cloud services, and elsewhere where available | Admin console report |
| E5 | Do administrators use a separate admin account, with no email or web browsing on it? | Yes | Account list |
| E6 | Are special access rights removed when a role changes? | Yes | Review record |
| E7 | Are password guesses limited? | MFA, or increasing delays (no more than 10 guesses in 5 minutes), or lock after no more than 10 failures | Settings |
| E8 | Are password length rules met? | With MFA: at least 8. Without: at least 12, or at least 8 with common passwords blocked. No maximum length | Settings |
| E9 | Are staff helped to use unique passwords, with a password manager or secure storage, without forced expiry or complexity rules? | Yes | Staff guidance |
| E10 | Is there a way to change passwords quickly after a suspected compromise? | Yes | Procedure |

Passkeys, security keys, biometrics and similar are accepted passwordless methods.

## F. Malware protection
| # | Question | What is needed | Proof |
|---|---|---|---|
| F1 | Does every device in scope use anti-malware (Windows or macOS) or application allow-listing (any device)? | At least one, active | Device report |
| F2 | If anti-malware: is it updated, blocking malware and malicious code, and blocking malicious websites? | All of these | Screenshot |
| F3 | If allow-listing: are apps approved before use, the list kept current, and unsigned apps blocked? | All of these | Approved list |

## G. Good practice, not required for certification
- Are important files backed up automatically, and has a restore been tested?
- Do staff know how to report a suspicious email or lost device?
- Is there a written incident plan?

## Fees and funding
| Item | What the official pages say |
|---|---|
| Cyber Essentials | From £320 + VAT, priced by organisation size ([NCSC](https://www.ncsc.gov.uk/cyberessentials/overview)) |
| Cyber Essentials Plus | Quoted individually (same page) |
| First Step Fund | 75% discount for SMEs seeking a new certificate, to end of March 2027 or until funds run out ([GOV.UK](https://www.gov.uk/government/publications/cyber-essentials-funding-package/cyber-essentials-funding-package), [apply](https://firststep.iasme.co.uk/)) |
| Cyber insurance | Included for UK organisations under £20m turnover that certify the whole organisation; NCSC states a £25,000 limit |

## Check before quoting a client
- The fee for each size band and the 12-month renewal: IASME's page blocked automated access.
- The current official question set, including which answers fail outright: [IASME question download](https://iasme.co.uk/cyber-essentials/free-download-of-self-assessment-questions/).
