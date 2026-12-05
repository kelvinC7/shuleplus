import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import { reportsService } from "../services/reports.service";

export class ReportsController {
  async run(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const query = (key: string) =>
        typeof req.query[key] === "string"
          ? String(req.query[key])
          : undefined;
      const data = await reportsService.run(
        req.organizationRef!,
        String(req.params.type),
        {
          dateFrom: query("dateFrom"),
          dateTo: query("dateTo"),
          status: query("status"),
          search: query("search"),
          purchaseDateFrom: query("purchaseDateFrom"),
          purchaseDateTo: query("purchaseDateTo"),
          salesDateFrom: query("salesDateFrom"),
          salesDateTo: query("salesDateTo"),
          item: query("item"),
          size: query("size"),
          academicYear: query("academicYear"),
          term: query("term"),
        },
      );
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const reportsController = new ReportsController();
