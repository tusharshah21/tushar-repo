import { tool } from "ai";
import { z } from "zod";

import {
  companies,
  projects,
  socialMedia,
  testimonials,
  workExperience,
} from "@/data";
import { TECH_NAMES } from "@/lib/agent/tech-names";

const noInput = z.object({});

const EMAIL = "tusharkumarshah14394@gmail.com";

const linkTo = (site: string) =>
  socialMedia.find(({ link }) => link.includes(site))?.link;

const toProject = ({ title, des, iconLists, link }: (typeof projects)[number]) => ({
  title,
  description: des,
  technologies: iconLists.flatMap((icon) => TECH_NAMES[icon] ?? []),
  url: link,
});

// The model only gets facts: no icon paths, CSS classes or image URLs. It would
// repeat them to visitors or guess from them, and they cost tokens.
export const tools = {
  get_projects: tool({
    description: "List all of Tushar's projects.",
    inputSchema: noInput,
    execute: async () => projects.map(toProject),
  }),
  get_project_details: tool({
    description: "Get one project by name.",
    inputSchema: z.object({
      name: z.string().describe("Full or partial project name"),
    }),
    execute: async ({ name }) => {
      const project = projects.find((p) =>
        p.title.toLowerCase().includes(name.trim().toLowerCase())
      );
      return project ? toProject(project) : { error: `No project matches "${name}"` };
    },
  }),
  get_experience: tool({
    description: "List Tushar's work experience.",
    inputSchema: noInput,
    execute: async () =>
      workExperience.map(({ title, brand, desc }) => ({
        title,
        company: brand.trim(),
        description: desc.trim(),
      })),
  }),
  get_skills: tool({
    description: "List the technologies Tushar works with.",
    inputSchema: noInput,
    execute: async () => companies.map(({ name }) => name),
  }),
  get_testimonials: tool({
    description: "List testimonials from people Tushar has worked with.",
    inputSchema: noInput,
    execute: async () =>
      testimonials.map(({ quote, name, title }) => ({ quote, name, title })),
  }),
  get_contact_info: tool({
    description: "Get the ways to contact Tushar.",
    inputSchema: noInput,
    execute: async () => ({
      email: EMAIL,
      github: linkTo("github.com"),
      linkedin: linkTo("linkedin.com"),
    }),
  }),
};
