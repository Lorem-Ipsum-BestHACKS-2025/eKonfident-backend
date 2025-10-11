import { UpdateReportDto } from "./dto/update-report.dto";
import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateReportDto } from './dto/create-report.dto';
import { DatabaseService } from "src/database/database.service";
import { FindAllReportDto } from "./dto/find-all-report.dto";
import { Prisma } from "generated/prisma";

@Injectable()
export class ReportService {
  constructor(private database: DatabaseService) {}
  async create(createReportDto: CreateReportDto) {
  return this.database.report.create({
    data: createReportDto,
  });
  }

async findAll(query: FindAllReportDto) {
  const reports = await this.database.report.findMany({
    where: {
      konfident: query.konfident,
    },
  });

  return reports.map(report => {
    if (report.konfident) {
      const { nieKonfidentCategory, ...rest } = report;
      return rest;
    } else {
      const { konfidentCategory, ...rest } = report;
      return rest;
    }
  });
}

  async findOne(id: number) {
    return await this.database.report.findUnique({where: { id }})
  }

async update(id: number, updateReportDto: UpdateReportDto) {
  const { upvoteChange, downvoteChange } = updateReportDto;

  const dataToUpdate: Prisma.ReportUpdateInput = {};

  if (upvoteChange != null) {
    dataToUpdate.upvotes = {
      [upvoteChange === 1 ? 'increment' : 'decrement']: 1,
    };
  }

  if (downvoteChange != null) {
    dataToUpdate.downvotes = {
      [downvoteChange === 1 ? 'increment' : 'decrement']: 1,
    };
  }

  if (Object.keys(dataToUpdate).length === 0) {
    const report = await this.database.report.findUnique({ where: { id } });
    if (report == null) {
      throw new NotFoundException(`Report with ID ${id.toString()} not found`);
    }
    return report;
  }
  
  try {
    return await this.database.report.update({
      where: { id },
      data: dataToUpdate,
    });
  } catch (error) {
    if(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(`Report with ID ${id.toString()} not found`);
    }
    throw error;
  }
}

}
