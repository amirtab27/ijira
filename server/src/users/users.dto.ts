import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  Min,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/password';
import { PageInfoDto, PageQueryDto } from '../common/pagination';

const SITE_ROLES = ['admin', 'user'] as const;
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** Unlike @IsOptional, this still refuses null: for fields that may be left out but have no empty state. */
const OmitOnly = () => ValidateIf((_, value) => value !== undefined);

/** IANA names only. Intl alone would also accept offsets such as +05:30, which don't follow daylight saving. */
@ValidatorConstraint({ name: 'isTimeZone' })
class IsTimeZone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }
  defaultMessage(): string {
    return 'timeZone must be an IANA time zone name, such as Asia/Kolkata';
  }
}

export class UserDto {
  @ApiProperty({ type: Number, example: 7 })
  id!: number;

  @ApiProperty({ type: String, example: 'asha.rao' })
  username!: string;

  @ApiProperty({ type: String, example: 'Asha Rao' })
  displayName!: string;

  @ApiProperty({ type: String, example: 'asha.rao@example.com' })
  email!: string;

  @ApiProperty({ type: String, nullable: true, example: 'E1042' })
  employeeId!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Image URL. Null means show the initials (US-03).' })
  avatarUrl!: string | null;

  @ApiProperty({ type: String, example: 'AR', description: 'One or two letters from the display name, for the default avatar.' })
  initials!: string;

  @ApiProperty({ type: String, example: 'Asia/Kolkata', description: 'IANA name.' })
  timeZone!: string;

  @ApiProperty({ type: Number, example: 40 })
  weeklyCapacityHours!: number;

  @ApiProperty({ enum: SITE_ROLES, enumName: 'SiteRole', example: 'user' })
  siteRole!: 'admin' | 'user';

  @ApiProperty({ type: Boolean, description: 'False once deactivated.' })
  active!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'US-04. Null if never signed in.' })
  lastSignInAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}

export class UserListDto extends PageInfoDto {
  @ApiProperty({ type: [UserDto] })
  items!: UserDto[];
}

export class ListUsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Matches part of the display name, username or email.', maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'active', 'deactivated'], default: 'all' })
  @IsOptional()
  @IsEnum(['all', 'active', 'deactivated'])
  status: 'all' | 'active' | 'deactivated' = 'all';
}

/** The fields a person may change on their own profile (US-03). All optional; send only what changes. */
export class UpdateProfileDto {
  @ApiPropertyOptional({ type: String, example: 'Asha Rao', minLength: 1, maxLength: 120 })
  @OmitOnly()
  @trim()
  @IsString()
  @Length(1, 120)
  displayName?: string;

  @ApiPropertyOptional({ type: String, example: 'asha.rao@example.com', maxLength: 254 })
  @OmitOnly()
  @trim()
  @IsString()
  @Length(1, 254)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'E1042', minLength: 1, maxLength: 64 })
  @IsOptional()
  @trim()
  @IsString()
  @Length(1, 64)
  employeeId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'An https image URL, or null to go back to initials.', maxLength: 2048 })
  @IsOptional()
  @trim()
  @IsString()
  @Length(1, 2048)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  avatarUrl?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Asia/Kolkata', description: 'IANA name.' })
  @OmitOnly()
  @Validate(IsTimeZone)
  timeZone?: string;

  @ApiPropertyOptional({ type: Number, example: 40, minimum: 0, maximum: 168 })
  @OmitOnly()
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(168)
  weeklyCapacityHours?: number;
}

const USERNAME_RULE = /^[A-Za-z0-9._-]{2,64}$/;
const USERNAME_MESSAGE = 'username must be 2 to 64 letters, digits, dots, underscores or hyphens';

/** Admin edit: the profile, plus the username and the site role (US-05). */
export class UpdateUserDto extends UpdateProfileDto {
  // No @ in a username, so one person's username can never be another person's email at sign-in.
  @ApiPropertyOptional({ type: String, example: 'asha.rao', pattern: USERNAME_RULE.source })
  @OmitOnly()
  @trim()
  @IsString()
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  username?: string;

  @ApiPropertyOptional({ enum: SITE_ROLES, enumName: 'SiteRole' })
  @OmitOnly()
  @IsEnum(SITE_ROLES)
  siteRole?: 'admin' | 'user';
}

export class PasswordFieldDto {
  @ApiProperty({ type: String, format: 'password', minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH)
  newPassword!: string;
}

export class ChangePasswordDto extends PasswordFieldDto {
  @ApiProperty({ type: String, format: 'password', maxLength: PASSWORD_MAX_LENGTH })
  @IsString()
  @Length(1, PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}

/** Accounts are created by site admins, with no self sign-up (A-01). */
export class CreateUserDto extends OmitType(UpdateProfileDto, ['displayName', 'email'] as const) {
  @ApiProperty({ type: String, example: 'asha.rao', pattern: USERNAME_RULE.source })
  @trim()
  @IsString()
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  username!: string;

  @ApiProperty({ type: String, example: 'Asha Rao', minLength: 1, maxLength: 120 })
  @trim()
  @IsString()
  @Length(1, 120)
  displayName!: string;

  @ApiProperty({ type: String, example: 'asha.rao@example.com', maxLength: 254 })
  @trim()
  @IsString()
  @Length(1, 254)
  @IsEmail()
  email!: string;

  @ApiProperty({ type: String, format: 'password', minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH)
  password!: string;

  @ApiPropertyOptional({ enum: SITE_ROLES, enumName: 'SiteRole', default: 'user' })
  @OmitOnly()
  @IsEnum(SITE_ROLES)
  siteRole?: 'admin' | 'user';
}

export const USERNAME_PATTERN = USERNAME_RULE;
