import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateCommentDto } from './dto/create-comment.dto';
import { DatabaseService } from 'src/database/database.service';
import { Prisma } from 'generated/prisma';

@Injectable()
export class CommentService {
  constructor(private database: DatabaseService) {}
  async create(createCommentDto: CreateCommentDto) {
    try {
      await this.database.comment.create({
      data: {
        firstName: createCommentDto.firstname,
        lastName: createCommentDto.lastname,
        nickname: createCommentDto.nickname,
        content: createCommentDto.content,
        email: createCommentDto.email,
        reportId: createCommentDto.reportId
      }
    })
  } catch (error: unknown) {
    const databaseError = error as Prisma.PrismaClientKnownRequestError
    if(databaseError.code === "P2003") {
      throw new BadRequestException("Report with this id is missing")
    }
  }
  }

  async findAll() {
    return await this.database.comment.findMany()
  }

    async findByReport(id: number) {
      return await this.database.comment.findMany({where: { reportId: id }})
    }
}
