import { tool } from "ai";
import { z } from "zod";

import {
  companies,
  projects,
  socialMedia,
  testimonials,
  workExperience,
} from "@/data";

const noInput = z.object({});

// v1 returns the data exactly as the site stores it (icon paths, CSS classes and
// all) so the traces show what the model really receives.
export const tools = {
  get_projects: tool({
    description: "List all of Tushar's projects.",
    inputSchema: noInput,
    execute: async () => projects,
  }),
  get_project_details: tool({
    description: "Get one project by name.",
    inputSchema: z.object({
      name: z.string().describe("Full or partial project name"),
    }),
    execute: async ({ name }) =>
      projects.find((p) =>
        p.title.toLowerCase().includes(name.trim().toLowerCase())
      ) ?? { error: `No project matches "${name}"` },
  }),
  get_experience: tool({
    description: "List Tushar's work experience.",
    inputSchema: noInput,
    execute: async () => workExperience,
  }),
  get_skills: tool({
    description: "List the technologies Tushar works with.",
    inputSchema: noInput,
    execute: async () => companies,
  }),
  get_testimonials: tool({
    description: "List testimonials from people Tushar has worked with.",
    inputSchema: noInput,
    execute: async () => testimonials,
  }),
  get_contact_info: tool({
    description: "Get the ways to contact Tushar.",
    inputSchema: noInput,
    execute: async () => socialMedia,
  }),
};
