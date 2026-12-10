export type StageKind = "open" | "won" | "lost";
/** What a stage stands for in the indicators, whatever it is renamed to. */
export type StageRole = "lead" | "contacted" | "qualified" | "proposal" | "negotiation" | null;

export type Stage = { id: string; pipelineId: string; name: string; color: string; probability: number; position: number; kind: StageKind; role: StageRole };
export type Pipeline = { id: string; name: string; position: number };
export type Person = { id: string; email: string; displayName: string | null };
export type Company = { id: string; name: string; legalName: string; taxId: string; domain: string; sector: string; address: string; country: string; phone: string; notes: string };
export type Opportunity = {
	id: string; pipelineId: string; stageId: string; companyId: string | null; title: string;
	amount: number; monthly: number; currency: string; closeDate: string | null; source: string;
	nextStep: string; nextDate: string | null; tags: string[]; lostReason: string; description: string;
	stageChangedAt: string; lastActivityAt: string; createdAt: string;
};
export type OpportunityCard = Opportunity & { companyName: string | null; contact: Person | null; openTasks: number; overdueTasks: number };
export type Board = { pipelines: Pipeline[]; stages: Stage[]; pipelineId: string; opportunities: OpportunityCard[]; companies: Company[] };

export type Activity = { id: string; kind: "created" | "stage" | "amount" | "note" | "call" | "meeting"; body: string; createdAt: string };
export type OpportunityDetail = {
	opportunity: Opportunity;
	contacts: Person[];
	company: Company | null;
	activities: Activity[];
	emails: { id: string; subject: string | null; direction: "inbound" | "outbound"; createdAt: string; with: string }[];
	meetings: { id: string; title: string; createdAt: string; summary: string | null }[];
};

/** The value of a deal over its first year, in cents. */
export const dealValue = (deal: { amount: number; monthly: number }) => deal.amount + deal.monthly * 12;
