"use client";

import { useLanguage } from "@/components/language-provider";
import { TaskList } from "@/components/tasks/task-list";

export default function TasksPage() {
	const { t } = useLanguage();
	return (
		<div className="px-4 py-8 lg:px-12">
			<div className="w-full max-w-3xl space-y-5">
				<h1 className="text-2xl font-medium md:text-3xl">{t("tasks.title")}</h1>
				<TaskList />
			</div>
		</div>
	);
}
